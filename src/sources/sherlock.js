// Sherlock — live listings page https://audits.sherlock.xyz/bug-bounties
// Sherlock charges a $250 USDC stake per High/Critical report (platform default,
// per Sherlock docs) — so every program here FAILS Mas's $5 fee rule today.
// This source is tracked for completeness + new-program detection, not for
// candidates. Parsing is lenient: count unique bounty IDs from links.
import { fetchText } from '../http.js';
import { createHash } from 'node:crypto';

const URL = 'https://audits.sherlock.xyz/bug-bounties';

export async function fetchSherlock() {
  const html = await fetchText(URL, { timeoutMs: 60000 });
  const ids = new Set();
  const re = /bount(?:y|ies)[/-](\d{2,4})/g;
  let m;
  while ((m = re.exec(html))) ids.add(Number(m[1]));
  // Also catch /bug-bounties/<id> style links.
  const re2 = /\/bug-bounties\/(\d{2,4})/g;
  while ((m = re2.exec(html))) ids.add(Number(m[1]));
  const sorted = [...ids].sort((a, b) => a - b);
  return {
    source: 'sherlock',
    fetchedAt: new Date().toISOString(),
    url: URL,
    rawSha: createHash('sha256').update(html).digest('hex').slice(0, 12),
    bountyIds: sorted,
    count: sorted.length,
    newestId: sorted.length ? sorted[sorted.length - 1] : null,
    // Fee note (not per-program verified): $250 USDC stake default everywhere.
    programs: sorted.map((id) => ({
      platform: 'sherlock',
      slug: String(id),
      name: `Sherlock bounty ${id}`,
      url: `${URL}/${id}`,
      launchDate: null,
      endDate: null,
      maxBounty: null,
      feeUsd: 250,
      isPayToSubmit: true,
      kyc: null,
      currency: 'USDC',
      status: 'live',
      tagsText: '',
      raw: { bountyId: id },
    })),
  };
}
