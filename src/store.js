// Persistent state: JSON files under data/ (no DB dependency).
// - state.json: last run id, per-source baseline (slug -> fee/status snapshot),
//   known candidates already reported.
// - runs/scan-YYYYMMDD-HHmm.json: full run output.
// - baseline/ (optional seed): prior scout snapshots (e.g. scout-4) so the
//   first live run diffs against 27 Nov 2026 instead of against nothing.
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';

const statePath = join(config.dataDir, 'state.json');

export async function loadState() {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return { version: 1, runs: 0, lastRunId: null, baselines: {}, reported: {} };
  }
}

export async function saveState(state) {
  await mkdir(config.dataDir, { recursive: true });
  await writeFile(statePath, JSON.stringify(state, null, 1));
}

export async function saveRun(run) {
  const dir = join(config.dataDir, 'runs');
  await mkdir(dir, { recursive: true });
  const path = join(dir, `scan-${run.runId}.json`);
  await writeFile(path, JSON.stringify(run, null, 1));
  return path;
}

export async function listRuns() {
  try {
    const files = await readdir(join(config.dataDir, 'runs'));
    return files.filter((f) => f.endsWith('.json')).sort().reverse();
  } catch {
    return [];
  }
}

export async function loadRecentRuns(n = 5) {
  const files = await listRuns();
  const out = [];
  for (const f of files.slice(0, n)) {
    try {
      out.push(JSON.parse(await readFile(join(config.dataDir, 'runs', f), 'utf8')));
    } catch {
      // Skip a corrupt run file — the dashboard must never break on it.
    }
  }
  return out;
}

export async function loadLatestRun() {
  const files = await listRuns();
  if (!files.length) return null;
  return JSON.parse(await readFile(join(config.dataDir, 'runs', files[0]), 'utf8'));
}

// Recorded notable finds (data/highlights.json): dated observations the
// scout already verified, e.g. the 28 Nov fee-flip wave. Rendered on the
// dashboard as proof the scout finds real things — never invented.
export async function loadHighlights() {
  try {
    return JSON.parse(await readFile(join(config.dataDir, 'highlights.json'), 'utf8'));
  } catch {
    return null;
  }
}

// Seed baseline from prior scout snapshots if present in data/baseline/.
// Files: immunefi.json (records array, .slug), cantina.json (array, .id).
export async function loadSeedBaseline() {
  const seed = {};
  // Fee fields differ per source: Immunefi uses isPayToSubmit/payToSubmitFeeUsdc,
  // Cantina uses submissionFee (string "0.00"/"5.00"/null). Mixing them up makes
  // every Cantina program look like a $0→$fee flip — a bug run 1 actually hit.
  const feeOf = (src, r) => {
    if (src === 'cantina') {
      const f = r.submissionFee;
      if (f === null || f === undefined || f === '') return 0;
      const n = Number(f);
      return Number.isFinite(n) ? n : null;
    }
    return r.isPayToSubmit ? Number(r.payToSubmitFeeUsdc ?? NaN) : 0;
  };
  for (const [key, file, idFn] of [
    ['immunefi', 'immunefi.json', (r) => r.slug],
    ['cantina', 'cantina.json', (r) => r.id],
  ]) {
    try {
      const raw = JSON.parse(await readFile(join(config.dataDir, 'baseline', file), 'utf8'));
      const arr = Array.isArray(raw) ? raw : raw.data || [];
      const map = {};
      for (const r of arr) {
        const id = idFn(r);
        if (id) map[id] = { feeUsd: feeOf(key, r), name: r.project || r.name || id };
      }
      seed[key] = map;
    } catch {
      // No seed for this source — first run becomes the baseline.
    }
  }
  return seed;
}
