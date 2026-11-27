// Unit tests (node --test). No network: pure builders + stub-mode fileIssue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileIssue, buildIssueTitle, buildIssueBody, issuePath } from '../src/connectors/github.js';

const candidate = {
  platform: 'immunefi',
  slug: 'lido-lend',
  name: 'Lido Lend',
  url: 'https://immunefi.com/bug-bounty/lido-lend/information/',
  why: 'new-program',
  feeUsd: 0,
  filter: { pass: true, prior: 'MEDIUM' },
};

// --- gateway path construction (no network).
test('issuePath: /repos/<owner>/<repo>/issues', () => {
  assert.equal(issuePath('someone/scout'), '/repos/someone/scout/issues');
});

// --- title/body builders: short, factual, honest.
test('buildIssueTitle: name + platform + slug', () => {
  const t = buildIssueTitle(candidate);
  assert.match(t, /Lido Lend/);
  assert.match(t, /immunefi\/lido-lend/);
  assert.match(t, /scout-candidate/);
});
test('buildIssueBody: name, platform, slug, why, fee, url, runId, disclaimer', () => {
  const b = buildIssueBody(candidate, '20261128-010000');
  assert.match(b, /Lido Lend/);
  assert.match(b, /immunefi \/ slug: lido-lend/);
  assert.match(b, /new-program/);
  assert.match(b, /\$0/);
  assert.match(b, /immunefi\.com\/bug-bounty\/lido-lend/);
  assert.match(b, /20261128-010000/);
  assert.match(b, /NOT a finding/);
});
test('buildIssueBody: tolerates missing fee/url (Lido-style candidate)', () => {
  const b = buildIssueBody({ name: 'Lido Lend (market activated)', platform: 'immunefi', slug: 'lido-lend', why: 'lido-activation', filter: { prior: 'HIGH' } }, '20261128-010000');
  assert.match(b, /lido-activation/);
  assert.match(b, /\$\?/);
});

// --- no repo configured: logged no-op stub, never throws.
test('fileIssue: empty repo is a no-op stub', async () => {
  const res = await fileIssue({ repo: '', title: 't', body: 'b' });
  assert.equal(res.stubbed, true);
  assert.equal(res.reason, 'no repo configured');
});
test('fileIssue: malformed repo is a no-op stub', async () => {
  for (const bad of ['no-slash', 'a/b/c', ' / ', '/repo', 'owner/']) {
    const res = await fileIssue({ repo: bad, title: 't', body: 'b' });
    assert.equal(res.stubbed, true, bad);
    assert.equal(res.reason, 'no repo configured', bad);
  }
});

// --- stub mode (no gateway URL): logged stub, never throws, never needs a credential.
test('fileIssue: valid repo without gateway URL returns stubbed', async () => {
  const res = await fileIssue({ repo: 'someone/scout', title: 't', body: 'b', labels: ['scout-candidate'] });
  assert.equal(res.stubbed, true);
});

// --- config: the repo is NEVER hardcoded. Default is '' (empty); env wins.
function readGithubRepo(envOverrides) {
  const env = { ...process.env };
  delete env.GITHUB_REPO;
  Object.assign(env, envOverrides);
  const repoRoot = new URL('..', import.meta.url).pathname;
  const out = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `import { config } from '${repoRoot}src/config.js'; console.log(config.githubRepo);`],
    { encoding: 'utf8', env },
  );
  return out.trim();
}
test('config: githubRepo defaults to empty string, never a hardcoded owner', () => {
  assert.equal(readGithubRepo({}), '');
});
test('config: githubRepo comes from env when set', () => {
  assert.equal(readGithubRepo({ GITHUB_REPO: 'someone/scout' }), 'someone/scout');
});
