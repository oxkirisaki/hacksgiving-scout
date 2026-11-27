// One-off: ask the brain to judge the historical 27-program fee-flip wave
// and store the verdict in data/highlights.json (brainVerdict).
// Run on the Sprite (needs the gateway env): node scripts/flip-verdict.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { summarize } from '../src/brain.js';

const hlPath = new URL('../data/highlights.json', import.meta.url);
const hl = JSON.parse(await readFile(hlPath, 'utf8'));
const prompt = [
  'You triage bug-bounty intake for a human hunter. Rules: submit fee $0 always ok, $1-$5 only for a valid High/Critical finding; never Mantis; EVM smart contracts only; clear payment required. Long-running programs need High-Critical findings (non-obvious bugs only); brand-new programs need at least Medium.',
  '',
  `Historical finding from the scout's first run (28 Nov 2026): 27 Immunefi programs changed submit fees in one day — 20 went free -> $25: ${hl.freeToPaid.join(', ')}. 7 raised: ${hl.raised.join(', ')}. The pool of $0-fee programs shrank 54 -> 34.`,
  '',
  'In under 80 words, judge: what should the hunter do about this wave? Which flipped programs (if any) are still worth watching, and what is the one-line takeaway?',
].join('\n');
const res = await summarize(prompt, { maxTokens: 1000 });
const text = res?.choices?.[0]?.message?.content?.trim() || null;
console.log('VERDICT:', text);
if (text) {
  hl.brainVerdict = text;
  await writeFile(hlPath, JSON.stringify(hl, null, 2) + '\n');
  console.log('SAVED to data/highlights.json');
} else {
  console.log('NO VERDICT — raw:', JSON.stringify(res).slice(0, 600));
  process.exitCode = 1;
}
