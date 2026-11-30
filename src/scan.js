// Scan orchestrator: pull every live source, diff vs baseline, apply Mas's
// filter, remember via Pinecone, write the daily report via Box.
// A scan NEVER claims a finding — it only surfaces intake candidates for a
// human Day-1. Numbers are always from the live pull, never from memory.
import { fetchImmunefi } from './sources/immunefi.js';
import { fetchCantina } from './sources/cantina.js';
import { fetchBbfy } from './sources/bbfy.js';
import { fetchSherlock } from './sources/sherlock.js';
import { fetchLido } from './sources/lido.js';
import { config } from './config.js';
import { filterProgram, isEndingSoon } from './filter.js';
import { loadState, saveState, saveRun, loadSeedBaseline } from './store.js';
import { rememberFinding, rememberRun } from './connectors/pinecone.js';
import { uploadReport } from './connectors/box.js';
import { fileIssue, buildIssueTitle, buildIssueBody } from './connectors/github.js';
import { summarize } from './brain.js';

function runIdNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

function diffAgainst(baseline, programs, idKey = 'slug') {
  const now = new Map(programs.map((p) => [String(p[idKey]), p]));
  const prev = baseline || {};
  const added = [];
  const removed = [];
  const feeFlips = [];
  for (const [id, p] of now) {
    if (!(id in prev)) added.push(p);
    else {
      const oldFee = prev[id]?.feeUsd;
      if (oldFee !== undefined && oldFee !== null && p.feeUsd !== null && oldFee !== p.feeUsd) {
        feeFlips.push({ program: p, oldFee, newFee: p.feeUsd });
      }
    }
  }
  for (const id of Object.keys(prev)) if (!now.has(id)) removed.push(id);
  return { added, removed, feeFlips };
}

function toBaseline(programs, idKey = 'slug') {
  const m = {};
  for (const p of programs) m[String(p[idKey])] = { feeUsd: p.feeUsd, name: p.name };
  return m;
}

export async function runScan({ trigger = 'scheduled' } = {}) {
  const runId = runIdNow();
  const startedAt = new Date().toISOString();
  const state = await loadState();
  const seed = await loadSeedBaseline();
  // Baseline precedence: stored state > seed file > empty (first run).
  const baseline = {
    immunefi: state.baselines.immunefi || seed.immunefi || {},
    cantina: state.baselines.cantina || seed.cantina || {},
    'bbfy-remedy': state.baselines['bbfy-remedy'] || {},
    'bbfy-hackenproof': state.baselines['bbfy-hackenproof'] || {},
    sherlock: state.baselines.sherlock || {},
  };
  const hadBaseline = Object.values(baseline).some((b) => Object.keys(b).length > 0);

  const sources = {};
  const errors = {};
  const fetchers = [
    ['immunefi', fetchImmunefi],
    ['cantina', fetchCantina],
    ['bbfy-remedy', () => fetchBbfy('remedy')],
    ['bbfy-hackenproof', () => fetchBbfy('hackenproof')],
    ['sherlock', fetchSherlock],
    ['lido-lend-watch', fetchLido],
  ];
  for (const [key, fn] of fetchers) {
    try {
      sources[key] = await fn();
    } catch (e) {
      errors[key] = String(e?.message || e);
      sources[key] = null;
    }
  }

  // ---- Diff + filter ----
  const candidates = [];
  const rejected = [];
  const notes = [];
  const counts = {};

  const immunefiPrograms = sources.immunefi?.programs || [];
  counts.immunefi = immunefiPrograms.length;
  const dImm = diffAgainst(baseline.immunefi, immunefiPrograms);
  const cantinaPrograms = sources.cantina?.programs || [];
  const cantinaComps = sources.cantina?.competitions || [];
  counts.cantina = cantinaPrograms.length;
  counts.cantinaCompetitions = cantinaComps.length;
  const dCan = diffAgainst(baseline.cantina, cantinaPrograms, 'slug');
  counts['bbfy-remedy'] = sources['bbfy-remedy']?.programs.length ?? 0;
  counts['bbfy-hackenproof'] = sources['bbfy-hackenproof']?.programs.length ?? 0;
  counts.sherlock = sources.sherlock?.count ?? 0;

  // New programs on Immunefi + Cantina get the full filter.
  for (const p of [...dImm.added, ...dCan.added]) {
    const f = filterProgram(p);
    const rec = { ...p, raw: undefined, filter: f, why: 'new-program' };
    if (f.pass) candidates.push(rec);
    else rejected.push({ ...rec, rejectedReasons: f.reasons });
  }
  // Fee flips on known programs.
  for (const flip of [...dImm.feeFlips, ...dCan.feeFlips]) {
    const f = filterProgram(flip.program);
    const rec = { ...flip.program, raw: undefined, filter: f, why: 'fee-flip', oldFee: flip.oldFee, newFee: flip.newFee };
    if (f.pass) candidates.push(rec);
    else rejected.push({ ...rec, rejectedReasons: f.reasons });
  }
  // Ending-soon competitions (Cantina comps carry end dates; standing bounties do not).
  const endingSoon = [...cantinaComps].filter((c) => isEndingSoon(c));
  for (const c of endingSoon) {
    const f = filterProgram(c);
    const rec = { ...c, raw: undefined, filter: f, why: 'ending-soon' };
    if (f.pass) candidates.push(rec);
    else rejected.push({ ...rec, rejectedReasons: f.reasons });
  }
  // Lido Lend watch.
  const lido = sources['lido-lend-watch'];
  const lidoActivated = lido?.ok === true && lido.activated === true;
  if (lido?.ok !== true) notes.push(`Lido watch failed: ${lido?.error || errors['lido-lend-watch'] || 'unknown'}`);
  if (lidoActivated) {
    candidates.push({
      platform: 'immunefi',
      slug: 'lido-lend',
      name: 'Lido Lend (market activated)',
      url: 'https://immunefi.com/bug-bounty/lido-lend/information/',
      why: 'lido-activation',
      filter: { pass: false, prior: 'HIGH', reasons: ['requires human Day-1 verification'], checks: { note: 'market activated + TVL > 0 — re-check Day-1 triggers' } },
      lido,
    });
  }

  // De-dup candidates by platform+slug, keep first.
  const seen = new Set();
  const uniqueCandidates = candidates.filter((c) => {
    const k = `${c.platform}:${c.slug}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const summary = {
    runId,
    trigger,
    startedAt,
    finishedAt: new Date().toISOString(),
    hadBaseline,
    counts,
    errors,
    newPrograms: { immunefi: dImm.added.map((p) => p.slug), cantina: dCan.added.map((p) => p.slug) },
    removedPrograms: { immunefi: dImm.removed, cantina: dCan.removed },
    feeFlips: [...dImm.feeFlips, ...dCan.feeFlips].map((f) => ({ slug: f.program.slug, oldFee: f.oldFee, newFee: f.newFee })),
    endingSoon: endingSoon.map((c) => ({ slug: c.slug, name: c.name, endDate: c.endDate, feeUsd: c.feeUsd })),
    lido: lido?.ok ? { activated: lido.activated, controller: lido.controller, settlementEnabled: lido.settlementEnabled, rpc: lido.rpc } : { ok: false, error: lido?.error },
    candidates: uniqueCandidates,
    rejectedCount: rejected.length,
    rejectedSample: rejected.slice(0, 10).map((r) => ({ slug: r.slug, platform: r.platform, why: r.why, reasons: r.rejectedReasons })),
  };

  // ---- Remember + report (connectors; stubbed locally) ----
  for (const c of uniqueCandidates) {
    await rememberFinding({
      id: `candidate:${c.platform}:${c.slug}:${runId}`,
      kind: 'candidate',
      platform: c.platform,
      slug: c.slug,
      name: c.name,
      url: c.url,
      why: c.why,
      prior: c.filter?.prior || null,
      runId,
    }).catch((e) => console.error('pinecone rememberFinding failed:', e?.message || e));
  }
  // Never swallow memory/report failures silently — a failed upsert or
  // upload must show in the service log, or the dashboard lies about it.
  await rememberRun(summary).catch((e) => console.error('pinecone rememberRun failed:', e?.message || e));

  const reportMd = buildReport(summary);
  const reportRes = await uploadReport(`scan-${runId}.md`, reportMd).catch((e) => ({ error: String(e?.message || e) }));

  // ---- Brain verdict: the model judges THIS run's material (new programs,
  // fee flips, ending-soon) against Mas's rules and ranks what deserves a
  // human Day-1. Only called when there is material to judge; otherwise the
  // verdict is a local "nothing to judge" (no model call spent, no fake
  // model answer). The stub returns a labelled rule-based extract when no
  // gateway is configured — never a fake model answer.
  const judgeMaterial = {
    newPrograms: [...dImm.added, ...dCan.added].map((p) => ({ platform: p.platform, slug: p.slug, name: p.name, feeUsd: p.feeUsd, url: p.url })),
    feeFlips: [...dImm.feeFlips, ...dCan.feeFlips].map((f) => ({ slug: f.program.slug, name: f.program.name, oldFee: f.oldFee, newFee: f.newFee })),
    endingSoon: endingSoon.map((c) => ({ slug: c.slug, name: c.name, endDate: c.endDate, feeUsd: c.feeUsd })),
    passedFilter: uniqueCandidates.map((c) => ({ platform: c.platform, slug: c.slug, name: c.name, why: c.why, prior: c.filter?.prior })),
  };
  const hasMaterial =
    judgeMaterial.newPrograms.length + judgeMaterial.feeFlips.length + judgeMaterial.endingSoon.length > 0;
  let modelSummary = null;
  if (hasMaterial) {
    const prompt = [
      'You triage bug-bounty intake for a human hunter. Rules: submit fee $0 always ok, $1-$5 only for a valid High/Critical finding; never Mantis; EVM smart contracts only; clear payment required. Long-running programs need High-Critical findings (non-obvious bugs only); brand-new programs need at least Medium.',
      '',
      'This run found:',
      `- New programs: ${JSON.stringify(judgeMaterial.newPrograms)}`,
      `- Fee flips (old -> new $): ${JSON.stringify(judgeMaterial.feeFlips)}`,
      `- Ending soon: ${JSON.stringify(judgeMaterial.endingSoon)}`,
      `- Passed the hard filter: ${JSON.stringify(judgeMaterial.passedFilter)}`,
      '',
      'Rank the top 3 worth a human Day-1 (research phase) with one line each why, or reply NONE with one line why. Under 120 words.',
    ].join('\n');
    modelSummary = await summarize(prompt, { maxTokens: 1000 }).catch(() => null);
  } else {
    modelSummary = { skipped: true, reason: 'no new material this run — nothing to judge', summary: null };
  }

  // ---- File one GitHub issue per passing candidate ----
  // Never breaks the scan: every call is caught, and with no repo
  // configured fileIssue is a logged no-op stub. One issue per candidate
  // per runId is fine — no dedup across runs (a candidate that is still
  // passing next run gets a fresh issue; the human triages it once).
  const githubIssues = [];
  for (const c of uniqueCandidates) {
    try {
      const res = await fileIssue({
        repo: config.githubRepo,
        title: buildIssueTitle(c),
        body: buildIssueBody(c, runId, modelSummary),
        labels: ['scout-candidate'],
      });
      githubIssues.push({
        slug: c.slug,
        platform: c.platform,
        stubbed: !!res.stubbed,
        reason: res.reason || null,
        url: res.html_url || null,
        number: res.number || null,
      });
    } catch (e) {
      githubIssues.push({ slug: c.slug, platform: c.platform, error: String(e?.message || e) });
    }
  }
  summary.githubIssues = githubIssues;

  // ---- Persist new baselines ----
  state.baselines.immunefi = toBaseline(immunefiPrograms);
  state.baselines.cantina = toBaseline(cantinaPrograms, 'slug');
  if (sources['bbfy-remedy']) state.baselines['bbfy-remedy'] = toBaseline(sources['bbfy-remedy'].programs);
  if (sources['bbfy-hackenproof']) state.baselines['bbfy-hackenproof'] = toBaseline(sources['bbfy-hackenproof'].programs);
  if (sources.sherlock) state.baselines.sherlock = toBaseline(sources.sherlock.programs);
  state.runs = (state.runs || 0) + 1;
  state.lastRunId = runId;
  state.lastRunAt = summary.finishedAt;
  await saveState(state);
  const runPath = await saveRun({ ...summary, report: reportRes, modelSummary });

  return { ...summary, runPath, report: reportRes, modelSummary };
}

function buildReport(s) {
  const lines = [
    `# Bug-bounty scout — scan ${s.runId}`,
    ``,
    `Started ${s.startedAt}, finished ${s.finishedAt}. Baseline present: ${s.hadBaseline}.`,
    ``,
    `## Counts (live pull)`,
    ``,
    `- Immunefi programs: ${s.counts.immunefi ?? 'ERROR'}`,
    `- Cantina bounties: ${s.counts.cantina ?? 'ERROR'} (competitions: ${s.counts.cantinaCompetitions ?? '?'})`,
    `- Remedy (bbfy): ${s.counts['bbfy-remedy'] ?? 'ERROR'}`,
    `- HackenProof full directory (bbfy): ${s.counts['bbfy-hackenproof'] ?? 'ERROR'}`,
    `- Sherlock bounty IDs: ${s.counts.sherlock ?? 'ERROR'}`,
    ``,
    `## Changes vs baseline`,
    ``,
    `- New Immunefi: ${s.newPrograms.immunefi.join(', ') || 'none'}`,
    `- New Cantina: ${s.newPrograms.cantina.join(', ') || 'none'}`,
    `- Removed Immunefi: ${s.removedPrograms.immunefi.join(', ') || 'none'}`,
    `- Removed Cantina: ${s.removedPrograms.cantina.join(', ') || 'none'}`,
    `- Fee flips: ${s.feeFlips.length ? s.feeFlips.map((f) => `${f.slug} $${f.oldFee}→$${f.newFee}`).join(', ') : 'none'}`,
    `- Ending ≤7d: ${s.endingSoon.length ? s.endingSoon.map((c) => `${c.name} (${c.endDate})`).join(', ') : 'none'}`,
    ``,
    `## Lido Lend watch`,
    ``,
    s.lido?.ok === false
      ? `- Watch failed: ${s.lido.error}`
      : `- Activated: ${s.lido.activated} (controller ${s.lido.controller}, settlement ${s.lido.settlementEnabled}, via ${s.lido.rpc})`,
    ``,
    `## Candidates passing Mas's filter (${s.candidates.length})`,
    ``,
  ];
  for (const c of s.candidates) {
    lines.push(`- **${c.name}** (${c.platform}/${c.slug}) — why: ${c.why}, prior: ${c.filter?.prior || '?'} — ${c.url}`);
  }
  if (!s.candidates.length) lines.push('- none');
  lines.push(``, `## Rejected (${s.rejectedCount} shown: ${s.rejectedSample.length})`, ``);
  for (const r of s.rejectedSample) {
    lines.push(`- ${r.platform}/${r.slug} (${r.why}): ${r.reasons.join('; ')}`);
  }
  if (Object.keys(s.errors).length) {
    lines.push(``, `## Source errors`, ``);
    for (const [k, v] of Object.entries(s.errors)) lines.push(`- ${k}: ${v}`);
  }
  lines.push(``, `> Scout output only. A candidate is intake for a human Day-1, never a finding.`);
  return lines.join('\n');
}
