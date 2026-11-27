// Cantina — live API, no scraping.
// Bounties: https://api.cantina.xyz/api/v0/bounties
// Competitions: https://api.cantina.xyz/api/v0/competitions (entry fee matters)
import { fetchJson } from '../http.js';

const BOUNTIES_URL = 'https://api.cantina.xyz/api/v0/bounties';
const COMPS_URL = 'https://api.cantina.xyz/api/v0/competitions';

function feeOf(r) {
  const f = r.submissionFee;
  if (f === null || f === undefined || f === '') return 0;
  const n = Number(f);
  return Number.isFinite(n) ? n : null;
}

export function normalizeBounty(r) {
  return {
    platform: 'cantina',
    slug: r.id,
    name: r.name || r.id,
    url: r.url || `https://cantina.xyz/bounties/${r.id}`,
    launchDate: r.timeframe?.start || r.createdAt || null,
    endDate: r.timeframe?.end || null,
    maxBounty: r.totalRewardPot != null ? Number(r.totalRewardPot) : null,
    feeUsd: feeOf(r),
    isPayToSubmit: feeOf(r) > 0,
    kyc: true, // Cantina uses Persona + W-8; KTP acceptance unverified per program.
    currency: r.currencyCode || 'USDC',
    status: (r.status || '').toLowerCase() === 'live' ? 'live' : (r.status || 'unknown'),
    findings: r.totalFindings ?? null,
    tagsText: `${r.name || ''} ${(r.assetGroups || []).map((g) => g.name || '').join(' ')}`,
    raw: r,
  };
}

export function normalizeComp(r) {
  // Competitions charge an ENTRY fee, field name `entryFee` (not `submissionFee`).
  const entry = r.entryFee;
  const fee = entry === null || entry === undefined || entry === '' ? feeOf(r) : Number(entry);
  return {
    platform: 'cantina-competition',
    slug: r.id,
    name: r.name || r.id,
    url: r.url || `https://cantina.xyz/competitions/${r.id}`,
    launchDate: r.timeframe?.start || r.createdAt || null,
    endDate: r.timeframe?.end || null,
    maxBounty: r.totalRewardPot != null ? Number(r.totalRewardPot) : null,
    feeUsd: Number.isFinite(fee) ? fee : null,
    isPayToSubmit: Number.isFinite(fee) ? fee > 0 : null,
    kyc: true,
    currency: r.currencyCode || 'USDC',
    status: (r.status || '').toLowerCase(),
    findings: r.totalFindings ?? null,
    tagsText: r.name || '',
    raw: r,
  };
}

export async function fetchCantina() {
  const [bounties, comps] = await Promise.all([
    fetchJson(BOUNTIES_URL, { timeoutMs: 60000 }),
    fetchJson(COMPS_URL, { timeoutMs: 60000 }).catch((e) => {
      // Competitions endpoint is best-effort; bounties are the core feed.
      return { error: String(e?.message || e), data: [] };
    }),
  ]);
  const bList = Array.isArray(bounties) ? bounties : bounties.data || [];
  const cList = Array.isArray(comps) ? comps : comps.data || [];
  return {
    source: 'cantina',
    fetchedAt: new Date().toISOString(),
    programs: bList.map(normalizeBounty),
    competitions: cList.map(normalizeComp),
    compsError: comps.error || null,
  };
}
