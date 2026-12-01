// GitHub — issues: file one issue per candidate that passes Mas's filter,
// so a passing candidate becomes a trackable intake item instead of a
// line in a log.
//
// Gateway route (Sprites GitHub connector, OAuth, scopes repo + read:org):
//   POST <gateway>/repos/{owner}/{repo}/issues  { title, body, labels }
// No Authorization header — the gateway attaches the stored OAuth token.
// The repo is NEVER hardcoded: GITHUB_REPO (owner/repo) must come from env
// after the repo is created on GitHub. If it is empty, fileIssue is a
// no-op stub (logged, {stubbed:true, reason:'no repo configured'}) and the
// scan keeps running normally.
// Stub mode (no gateway URL): the call is logged via the gateway log
// helper and returns {stubbed:true} — never throws, never needs a
// credential. Labels are best-effort: if the create is rejected with
// labels (e.g. the label does not exist in the repo), retry once without
// labels; a second failure propagates to the caller (scan.js catches it).
import { gatewayCall, logCall, mode } from './gateway.js';
import { config } from '../config.js';

const REPO_RE = /^[^/\s]+\/[^/\s]+$/;

export function issuePath(repo) {
  return `/repos/${repo}/issues`;
}

export function buildIssueTitle(c) {
  return `[scout-candidate] ${c.name} (${c.platform}/${c.slug})`;
}

export function buildIssueBody(c, runId, verdict = null) {
  const lines = [
    'Scout intake candidate — NOT a finding. A human Day-1 still decides.',
    '',
    `- Program: ${c.name}`,
    `- Platform: ${c.platform} / slug: ${c.slug}`,
    `- Why it passed: ${c.why} (prior: ${c.filter?.prior || '?'})`,
    `- Submit fee: $${c.feeUsd ?? '?'} (verified live)`,
    `- Program URL: ${c.url || '?'}`,
    `- Scan run: ${runId}`,
    '',
    'Filter: fee verified live ≤ $5, not Mantis, EVM smart contracts, clear payment.',
  ];
  if (verdict) {
    lines.push('', `Brain verdict (${verdict.model || 'stub'}): ${verdict.summary || verdict.reason || 'none'}`);
  }
  return lines.join('\n');
}

export async function fileIssue({ repo, title, body, labels = ['scout-candidate'] } = {}) {
  // An explicitly passed repo (including '') wins over config; when the
  // caller passes nothing, the env-configured repo applies.
  const targetRepo = repo !== undefined ? repo : config.githubRepo;
  if (!targetRepo || !REPO_RE.test(targetRepo)) {
    const result = { stubbed: true, reason: 'no repo configured' };
    await logCall('github', '/repos/{owner}/{repo}/issues', { title, labels }, result);
    return result;
  }
  const path = issuePath(targetRepo);
  const payload = { title, body, labels };
  // If no gateway URL is configured, operate in stub mode: log and return stubbed.
  if (!config.githubGatewayUrl) {
    const result = { stubbed: true };
    await logCall('github', path, payload, result);
    return result;
  }
  if (mode === 'gateway') {
    try {
      return await gatewayCall('github', config.githubGatewayUrl, path, { body: payload });
    } catch (e) {
      // Labels may be rejected (unknown label in the repo) — retry once
      // without them instead of losing the issue.
      return await gatewayCall('github', config.githubGatewayUrl, path, { body: { title, body } });
    }
  }
  // Non-gateway mode with a gateway URL (unlikely) – fall back to direct call.
  return gatewayCall('github', config.githubGatewayUrl, path, { body: payload });
}
