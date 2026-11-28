// HTTP service + scheduler.
//   GET  /           dashboard (status, last run, latest candidates)
//   GET  /healthz    liveness
//   GET  /api/state  JSON state (last run summary)
//   GET  /connected  live connector probe (Hearth/snorecenter pattern):
//                    which connectors are wired, which are stubs, last-run
//                    source statuses — proves wiring, never claims otherwise.
//   POST /scan       run one scan NOW, synchronously (Pattern A wake-on-request).
//                    If SCOUT_TRIGGER_SECRET is set, requires header
//                    X-Scout-Trigger: <secret> so a public URL can't be abused
//                    to burn compute. 409 while a scan is already running.
//
// Scheduler: on a Sprite the in-process interval is OFF by default
// (SCHEDULER_ENABLED=false) — an external trigger (parent cron on the VM)
// hits POST /scan every 1–2 h; the Sprite sleeps between scans. Locally the
// interval runs so the dashboard is never empty.
import { createServer } from 'node:http';
import { config } from './config.js';
import { runScan } from './scan.js';
import { loadState, loadLatestRun, loadRecentRuns, listRuns, loadHighlights } from './store.js';
import { discoverConnectors, mode as connectorMode } from './connectors/gateway.js';

let running = null;
let lastSummary = null;

async function doScan(trigger) {
  if (running) return null;
  running = { runId: 'pending' };
  try {
    const s = await runScan({ trigger });
    lastSummary = s;
    return s;
  } catch (e) {
    lastSummary = { error: String(e?.message || e), at: new Date().toISOString() };
    throw e;
  } finally {
    running = null;
  }
}

function triggerScanAsync(trigger = 'manual') {
  if (running) return { alreadyRunning: true };
  doScan(trigger).catch(() => {});
  return { started: true };
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

const STYLE = `<style>
body{font-family:system-ui,sans-serif;max-width:820px;margin:2em auto;padding:0 1em;background:#0b1220;color:#e2e8f0;line-height:1.5}
a{color:#5eead4} h1{font-size:1.9em;margin:.2em 0} h2{font-size:1.2em;margin:1.4em 0 .4em;color:#f8fafc}
.card{background:#111c33;border:1px solid #1e293b;border-radius:12px;padding:1em 1.2em;margin:1em 0}
.hl{border-color:#5eead4}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.7em;margin:1em 0}
.stat{background:#111c33;border:1px solid #1e293b;border-radius:12px;padding:.8em;text-align:center}
.stat b{display:block;font-size:1.7em;color:#5eead4}
.muted{color:#94a3b8;font-size:.9em}
button{background:#5eead4;border:0;border-radius:8px;padding:.5em 1em;font-weight:600;cursor:pointer}
ul{margin:.3em 0}
table{width:100%;border-collapse:collapse} td,th{padding:.55em .7em;border-bottom:1px solid #1e293b;text-align:left;vertical-align:top}
.ok{color:#5eead4;font-weight:700}
</style>`;

function dashboard(state, latest, highlights, recent, runCount) {
  const s = latest || {};
  const cands = (s.candidates || []).map(
    (c) => `<li><b>${esc(c.name)}</b> (${esc(c.platform)}/${esc(c.slug)}) — ${esc(c.why)}, prior ${esc(c.filter?.prior || '?')} — <a href="${esc(c.url)}">${esc(c.url)}</a></li>`,
  ).join('') || '<li>none</li>';
  const counts = s.counts || {};
  const brain = s.modelSummary || {};
  // Stored runs from before the brain.js normalize fix keep the raw
  // completion (choices[0].message.content) with no `summary` — read both.
  const verdictText = brain.summary || brain.choices?.[0]?.message?.content || '';
  const brainText = brain.stubbed
    ? 'No model connected yet — connect the Ollama connector and the brain will rank what deserves a human Day-1.'
    : verdictText
      ? esc(verdictText)
      : brain.skipped
        ? `No verdict — ${esc(brain.reason || 'skipped')}`
        : 'No verdict yet this run.';
  const recentHtml = (recent || []).map((r) => {
    const v = r.modelSummary?.summary || r.modelSummary?.choices?.[0]?.message?.content || '';
    const one = v ? ` — “${esc(v.slice(0, 140))}${v.length > 140 ? '…' : ''}”` : '';
    return `<li><b>${esc(r.runId)}</b> (${esc((r.finishedAt || '').slice(0, 16).replace('T', ' '))}) — ${(r.candidates || []).length} candidate(s)${one}</li>`;
  }).join('') || '<li>none yet</li>';
  const brainModel = brain.stubbed
    ? 'stub (no model connected — rule-based extract)'
    : brain.model
      ? `${esc(brain.model)} via ${esc(brain.connector || 'ollama')}`
      : 'not connected';
  const flips = (s.feeFlips || []).map((f) => `<li>${esc(f.slug)}: $${esc(f.oldFee)} → $${esc(f.newFee)}</li>`).join('') || '<li>none</li>';
  const added = [...(s.newPrograms?.immunefi || []), ...(s.newPrograms?.cantina || [])];
  const addedHtml = added.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>none</li>';
  const ending = (s.endingSoon || []).map((c) => `<li>${esc(c.name)} — ends ${esc(c.endDate || '?')}</li>`).join('') || '<li>none</li>';
  const hl = highlights
    ? `<section class="card hl"><h2>🔎 Notable find — ${esc(highlights.title)}</h2><p>${esc(highlights.body)}</p>${highlights.brainVerdict ? `<p><b>Brain verdict:</b> ${esc(highlights.brainVerdict)}</p>` : ''}<p class="muted">Found ${esc(highlights.date)} · run ${esc(highlights.runId)} · fee flips: ${(highlights.freeToPaid || []).length} free→paid, ${(highlights.raised || []).length} raised</p></section>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Bug-bounty scout</title>
${STYLE}
</head><body>
<h1>Bug-bounty scout</h1>
<p class="muted">Lives on a Fly.io Sprite · scans Immunefi, Cantina, Remedy, HackenProof &amp; Sherlock · files a GitHub issue per passing candidate</p>
<p>Status: <b>${running ? 'scanning…' : 'idle'}</b> · runs: ${runCount ?? state.runs ?? 0} · last run: ${esc(latest?.runId || state.lastRunId || 'never')} (${esc(latest?.finishedAt || state.lastRunAt || '')})</p>
<p>Interval: ${config.schedulerEnabled ? `every ${config.scanIntervalMinutes} min (in-process)` : 'off — wake-on-request via POST /scan'} · <form method="post" action="/scan" style="display:inline"><button>Run scan now</button></form></p>
<div class="stats">
<div class="stat"><b>${counts.immunefi ?? '?'}</b>Immunefi programs</div>
<div class="stat"><b>${counts.cantina ?? '?'}</b>Cantina bounties</div>
<div class="stat"><b>${(s.candidates || []).length}</b>candidates passing</div>
<div class="stat"><b>${counts['bbfy-remedy'] ?? '?'}</b>Remedy</div>
<div class="stat"><b>${counts['bbfy-hackenproof'] ?? '?'}</b>HackenProof</div>
<div class="stat"><b>${counts.sherlock ?? '?'}</b>Sherlock IDs</div>
</div>
<p>Lido Lend activated: <b>${s.lido ? String(s.lido.activated) : '?'}</b></p>
${hl}
<section class="card"><h2>🧠 Brain verdict — this run</h2><p>${brainText}</p><p class="muted">Model: ${brainModel} · calls today: ${state.modelCalls || 0}/${config.dailyCalls}</p></section>
<section class="card"><h2>🕘 Recent runs</h2><ul>${recentHtml}</ul></section>
<section class="card"><h2>Changes vs baseline</h2>
<p><b>New programs:</b></p><ul>${addedHtml}</ul>
<p><b>Fee flips:</b></p><ul>${flips}</ul>
<p><b>Ending soon:</b></p><ul>${ending}</ul></section>
<h2>Candidates passing the filter (${(s.candidates || []).length})</h2>
<ul>${cands}</ul>
<p><a href="/api/state">/api/state</a> · <a href="/healthz">/healthz</a> · <a href="/connected">/connected</a></p>
<p><small>Scout output only — a candidate is intake for a human Day-1, never a finding.</small></p>
</body></html>`;
}

async function connectedProbe() {
  const state = await loadState();
  const latest = lastSummary || (await loadLatestRun());
  const connectors = {
    pinecone: { configured: !!config.pineconeGatewayUrl, index: config.pineconeIndex || null, role: 'memory (findings + run summaries)' },
    box: { configured: !!config.boxGatewayUrl, folderId: config.boxFolderId || null, role: 'reports (daily scan markdown)' },
    ollama: { configured: !!config.ollamaGatewayUrl, model: config.ollamaModel, role: 'primary brain (chat completions)' },
    openrouter: { configured: !!config.openrouterGatewayUrl, model: config.openrouterModel, role: 'fallback brain (:free models)' },
    github: { configured: !!config.githubGatewayUrl, repo: config.githubRepo || null, role: 'issues (one per passing candidate)' },
  };
  let discovery = null;
  try {
    discovery = await discoverConnectors();
  } catch (e) {
    discovery = { error: String(e?.message || e) };
  }
  const sourceStatus = {};
  if (latest?.counts) {
    for (const [k, v] of Object.entries(latest.counts)) sourceStatus[k] = { count: v, ok: true };
  }
  if (latest?.errors) {
    for (const [k, v] of Object.entries(latest.errors)) sourceStatus[k] = { ok: false, error: v };
  }
  return {
    mode: connectorMode, // 'gateway' on a Sprite, 'stub' locally
    connectors,
    discovery,
    sources: sourceStatus,
    lastRun: latest ? { runId: latest.runId, at: latest.finishedAt } : null,
    modelCallsToday: state.modelCalls || 0,
    modelBudget: config.dailyCalls,
  };
}

export function createApp() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (req.method === 'GET' && url.pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, ts: new Date().toISOString() }));
      } else if (req.method === 'GET' && url.pathname === '/api/state') {
        const state = await loadState();
        const latest = lastSummary || (await loadLatestRun());
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ state, running: !!running, latest }, null, 1));
      } else if (req.method === 'GET' && url.pathname === '/connected') {
        const probe = await connectedProbe();
        if (url.searchParams.get('format') === 'json' || req.headers.accept?.includes('application/json')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(probe, null, 1));
        } else {
          const rows = Object.entries(probe.connectors).map(([k, v]) => {
            const detail = [v.model ? `model ${esc(v.model)}` : '', v.index ? `index ${esc(v.index)}` : '', v.folderId ? `folder ${esc(v.folderId)}` : '', v.repo ? esc(v.repo) : ''].filter(Boolean).join(' · ');
            const status = v.configured ? '<span class="ok">wired</span>' : '<span class="muted">stub (not configured)</span>';
            return `<tr><td><b>${esc(k)}</b></td><td>${status}</td><td>${esc(v.role)}${detail ? `<br><span class="muted">${detail}</span>` : ''}</td></tr>`;
          }).join('');
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Connected — scout</title>${STYLE}</head><body><h1>Connectors</h1><p>Mode: <b>${esc(probe.mode)}</b> · last run: ${probe.lastRun ? esc(probe.lastRun.runId) : 'never'} · model calls today: ${probe.modelCallsToday}/${probe.modelBudget}</p><div class="card"><table><tr><th>connector</th><th>status</th><th>role</th></tr>${rows}</table></div><p><a href="/connected?format=json">JSON</a> · <a href="/">dashboard</a></p></body></html>`);
        }
      } else if (req.method === 'POST' && url.pathname === '/scan') {
        if (config.triggerSecret && req.headers['x-scout-trigger'] !== config.triggerSecret) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'missing or wrong X-Scout-Trigger' }));
          return;
        }
        if (running) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ alreadyRunning: true }));
          return;
        }
        const s = await doScan('http-trigger');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          runId: s.runId,
          counts: s.counts,
          candidates: s.candidates.map((c) => ({ name: c.name, platform: c.platform, slug: c.slug, why: c.why })),
          githubIssues: s.githubIssues || [],
          lido: s.lido,
          errors: s.errors,
        }));
      } else if (req.method === 'GET' && url.pathname === '/') {
        const state = await loadState();
        const latest = lastSummary || (await loadLatestRun());
        const highlights = await loadHighlights();
        const recent = await loadRecentRuns(5);
        const runCount = (await listRuns()).length;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(dashboard(state, latest, highlights, recent, runCount));
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('not found');
      }
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(e?.message || e) }));
    }
  });
}

export function startScheduler() {
  if (!config.schedulerEnabled) {
    console.log('in-process scheduler OFF (wake-on-request mode — trigger POST /scan)');
    return;
  }
  const ms = config.scanIntervalMinutes * 60 * 1000;
  setInterval(() => triggerScanAsync('scheduled'), ms);
  // First run shortly after boot so the dashboard is never empty.
  setTimeout(() => triggerScanAsync('startup'), 5000);
}
