// Immunefi directory — live pull of https://immunefi.com/bug-bounty/
// The page is a Next.js RSC payload. Escaping depth varies per fetch, so we
// unescape until `{"contentfulId":` appears, then balanced-brace parse each
// record. A naive split silently drops records — do not "simplify" this.
import { fetchText } from '../http.js';

const URL = 'https://immunefi.com/bug-bounty/';
const MARKER = '{"contentfulId":';

// JS equivalent of Python's repeated unicode_escape decode: the RSC payload's
// escaping depth varies per fetch (single/double/triple), so unescape until
// `{"contentfulId":` appears, up to 6 passes.
function unescapeUntil(text, marker) {
  let cur = text;
  for (let i = 0; i < 6; i++) {
    if (cur.includes(marker)) return cur;
    cur = cur
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return cur;
}

function parseRecords(text) {
  const txt = text.includes(MARKER) ? text : unescapeUntil(text, MARKER);
  const recs = [];
  let idx = 0;
  while (true) {
    const i = txt.indexOf(MARKER, idx);
    if (i < 0) break;
    let depth = 0;
    let j = i;
    let inStr = false;
    let esc = false;
    for (; j < txt.length; j++) {
      const c = txt[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
      } else {
        if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) break;
        }
      }
    }
    try {
      recs.push(JSON.parse(txt.slice(i, j + 1)));
    } catch {
      // Skip one unparseable record, keep the rest.
    }
    idx = j + 1;
  }
  return recs;
}

export function normalize(rec) {
  const tags = rec.tags || {};
  const flat = [
    ...(tags.language || []),
    ...(tags.ecosystem || []),
    ...(tags.programType || []),
    ...(tags.productType || []),
    ...(tags.general || []),
  ].join(' ');
  const fee = rec.isPayToSubmit ? Number(rec.payToSubmitFeeUsdc ?? NaN) : 0;
  return {
    platform: 'immunefi',
    slug: rec.slug,
    name: rec.project || rec.slug,
    url: `https://immunefi.com${rec.url || `/bug-bounty/${rec.slug}/information/`}`,
    launchDate: rec.launchDate || null,
    endDate: null, // Immunefi standing bounties carry no end date in the directory.
    maxBounty: rec.maxBounty ?? null,
    feeUsd: Number.isFinite(fee) ? fee : null,
    isPayToSubmit: rec.isPayToSubmit === true,
    kyc: rec.kyc === true,
    currency: 'USDC',
    status: rec.pausedAt ? 'paused' : 'live',
    tagsText: flat,
    raw: rec,
  };
}

export async function fetchImmunefi() {
  const html = await fetchText(URL, { timeoutMs: 60000 });
  const recs = parseRecords(html);
  if (recs.length < 50) {
    throw new Error(`Immunefi parse suspiciously small: ${recs.length} records`);
  }
  return { source: 'immunefi', fetchedAt: new Date().toISOString(), programs: recs.map(normalize) };
}
