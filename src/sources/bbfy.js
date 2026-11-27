// Remedy + HackenProof via the FULL bugbounty.fyi platform directories.
// Do NOT use HackenProof's own listing page: it shows only ~10 featured cards
// (a subset that misses programs). bugbounty.fyi lists the full directory.
// Parsing is lenient: prefer embedded __NEXT_DATA__ JSON, fall back to
// program-link regexes, always record the raw hash so silent changes are visible.
import { fetchText } from '../http.js';
import { createHash } from 'node:crypto';

const PLATFORMS = {
  remedy: 'https://bugbounty.fyi/platforms/remedy',
  hackenproof: 'https://bugbounty.fyi/platforms/hackenproof',
};

function sha(s) {
  return createHash('sha256').update(s).digest('hex').slice(0, 12);
}

function parseNextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function collectPrograms(nextData, html, platform) {
  const found = new Map(); // slug -> { name, url }
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && /program/i.test(k) && v.length > 0 && v.length < 120) {
        // Heuristic: object carrying a program-ish name + a slug/url sibling.
        const slug = node.slug || node.id || null;
        if (slug && typeof slug === 'string') {
          found.set(String(slug), {
            name: node.name || node.title || String(slug),
            url: node.url || node.link || null,
          });
        }
      }
      walk(v);
    }
  };
  if (nextData) walk(nextData.props?.pageProps ?? nextData);
  // Fallback: program links in the HTML. bugbounty.fyi is a Vite app; the
  // server-rendered page lists programs as /programs/<slug> links.
  const linkRe = /\/programs\/([a-z0-9][a-z0-9-]*)/g;
  let m;
  while ((m = linkRe.exec(html))) {
    const slug = decodeURIComponent(m[1]);
    if (!found.has(slug)) found.set(slug, { name: slug.replace(/-/g, ' '), url: null });
  }
  return [...found.entries()].map(([slug, v]) => ({
    platform,
    slug,
    name: v.name,
    url: v.url || `https://bugbounty.fyi/programs/${slug}`,
    launchDate: null,
    endDate: null,
    maxBounty: null,
    feeUsd: null, // Fee is NOT reliably in the listing; the filter must flag fee as UNVERIFIED.
    isPayToSubmit: null,
    kyc: null,
    currency: null,
    status: 'live',
    tagsText: '',
    raw: { source: 'bugbounty.fyi', slug },
  }));
}

export async function fetchBbfy(platform) {
  const url = PLATFORMS[platform];
  const html = await fetchText(url, { timeoutMs: 60000 });
  const nextData = parseNextData(html);
  const programs = collectPrograms(nextData, html, platform);
  return {
    source: `bbfy-${platform}`,
    fetchedAt: new Date().toISOString(),
    url,
    rawSha: sha(html),
    parsedVia: nextData ? 'next-data' : 'link-regex',
    programs,
  };
}
