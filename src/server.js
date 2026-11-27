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
import { loadState, loadLatestRun } from './store.js';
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

function dashboard(state, latest) {
  const s = latest || {};
  const cands = (s.candidates || []).map(
    (c) => `<li><b>${esc(c.name)}</b> (${esc(c.platform)}/${esc(c.slug)}) — ${esc(c.why)}, prior ${esc(c.filter?.prior || '?')} — <a href="${esc(c.url)}">${esc(c.url)}</a></li>`,
  ).join('') || '<li>none</li>';
  const counts = s.counts || {};
  return `<!doctype html><html><head><meta charset="utf-8"><title>Bug-bounty scout</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2em auto;padding:0 1em}code{background:#eee;padding:0 .3em}</style>
</head><body>
<h1>Bug-bounty scout</h1>
<p>Status: <b>${running ? 'scanning…' : 'idle'}</b> · runs: ${state.runs || 0} · last run: ${esc(state.lastRunId || 'never')} (${esc(state.lastRunAt || '')})</p>
<p>Interval: ${config.schedulerEnabled ? `every ${config.scanIntervalMinutes} min (in-process)` : 'off — wake-on-request via POST /scan'} · <form method="post" action="/scan" style="display:inline"><button>Run scan now</button></form></p>
<h2>Last run counts (live pull)</h2>
<ul>
<li>Immunefi: ${counts.immunefi ?? '?'}</li>
<li>Cantina: ${counts.cantina ?? '?'} (competitions: ${counts.cantinaCompetitions ?? '?'})</li>
<li>Remedy: ${counts['bbfy-remedy'] ?? '?'}</li>
<li>HackenProof (full dir): ${counts['bbfy-hackenproof'] ?? '?'}</li>
<li>Sherlock IDs: ${counts.sherlock ?? '?'}</li>
<li>Lido Lend activated: ${s.lido ? String(s.lido.activated) : '?'}</li>
</ul>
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
          const rows = Object.entries(probe.connectors).map(
            ([k, v]) => `<tr><td>${esc(k)}</td><td>${v.configured ? 'wired' : 'stub (not configured)'}</td><td>${esc(v.role)}</td></tr>`,
          ).join('');
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Connected — scout</title></head><body><h1>Connectors</h1><p>Mode: <b>${esc(probe.mode)}</b></p><table border="1" cellpadding="6"><tr><th>connector</th><th>status</th><th>role</th></tr>${rows}</table><p><a href="/connected?format=json">JSON</a></p></body></html>`);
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
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(dashboard(state, latest));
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
