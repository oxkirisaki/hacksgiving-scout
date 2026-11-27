// One-off: push this repo's code to GitHub via the Sprites gateway.
// Run INSIDE a Sprite (gateway calls only work from inside one):
//   GITHUB_GATEWAY_URL=https://api.sprites.dev/v1/gateway/github/<id> \
//   GITHUB_REPO=owner/repo node deploy/push-to-github.mjs [root]
// Creates one commit per file via the Contents API (no git binary needed).
// Runtime state (data/state.json, data/runs/, data/reports/, logs) is NOT
// pushed — only code, docs, demo, and the seed baselines in data/baseline/.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const gateway = (process.env.GITHUB_GATEWAY_URL || '').replace(/\/$/, '');
const repo = process.env.GITHUB_REPO || '';
if (!gateway || !repo) {
  console.error('Set GITHUB_GATEWAY_URL and GITHUB_REPO');
  process.exit(2);
}
const root = process.argv[2] || '/home/sprite/scout';

const INCLUDE_DIRS = ['src', 'test', 'deploy', 'docs', 'demo', 'data/baseline', 'scripts'];
const INCLUDE_FILES = ['README.md', 'package.json', 'Dockerfile', '.env.example', '.gitignore', 'data/highlights.json'];

async function walk(dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

const files = [];
for (const d of INCLUDE_DIRS) {
  try {
    files.push(...(await walk(join(root, d))));
  } catch {
    console.log(`skip missing dir: ${d}`);
  }
}
for (const f of INCLUDE_FILES) {
  try {
    await stat(join(root, f));
    files.push(join(root, f));
  } catch {
    console.log(`skip missing file: ${f}`);
  }
}

let ok = 0;
let skipped = 0;
const failed = [];
for (const abs of files.sort()) {
  const rel = relative(root, abs).split(sep).join('/');
  const content = (await readFile(abs)).toString('base64');
  // Skip unchanged files (avoids a junk commit per file on re-runs).
  let sha;
  const cur = await fetch(`${gateway}/repos/${repo}/contents/${rel}`, {
    signal: AbortSignal.timeout(30000),
  });
  if (cur.ok) {
    const j = await cur.json();
    if ((j.content || '').replace(/\s/g, '') === content) {
      console.log(`skip ${rel} (unchanged)`);
      skipped++;
      continue;
    }
    sha = j.sha;
  }
  const res = await fetch(`${gateway}/repos/${repo}/contents/${rel}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `Add ${rel} (scout deploy)`, content, branch: 'main', ...(sha ? { sha } : {}) }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const t = await res.text();
    console.log(`FAIL ${rel}: HTTP ${res.status} ${t.slice(0, 200)}`);
    failed.push(rel);
  } else {
    console.log(`ok ${rel}`);
    ok++;
  }
}
console.log(`pushed ${ok} files, ${skipped} skipped (unchanged), ${failed.length} failed`);
if (failed.length) process.exit(1);
