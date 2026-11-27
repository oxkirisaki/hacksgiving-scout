# Demo plan

## What to show (90 seconds)

1. **The live Sprite URL** — `GET /` dashboard: last run counts, 0 candidates
   (honest), Lido Lend "not activated".
2. **`GET /connected`** — the connector table: GitHub / Pinecone / Box /
   Ollama / OpenRouter wired vs stub, plus per-source live statuses. This
   is the proof the connectors are really used, not just declared. When a
   candidate passes, the scan JSON's `githubIssues` carries the filed
   issue URL — show that issue open in the repo.
3. **One real scan result** — the fee-flip wave (see below): the dashboard
   report + the saved run JSON. Narrate: "overnight, 20 programs flipped
   from free to paid — the agent caught it, verified it on the program
   pages, and the fee-$0 pool shrank 54 → 34."
4. **A `POST /scan` trigger** — curl the public URL, watch the Sprite wake
   and return a fresh summary. (Wake-on-request is the cost story: the
   Sprite sleeps between scans.)

Record with a screen recording of the live Sprite URL + the curl trigger.
Put the video at `docs/demo/scout-demo.mp4` (uncle-odds pattern) and link
it from the submit form. Video demos earn "bonus points" but don't affect
the score — the live URL is the real demo.

## Sample run (real, 28 Nov 2026 01:14 WIB)

[`sample-run.json`](sample-run.json) — full output of run `20261127-1814`
against live sources, diffed against the 27 Nov 21:35 baseline:

- Immunefi **152** programs, Cantina **77** bounties + **146** competitions,
  Remedy **47**, HackenProof full directory **60**, Sherlock **39** IDs.
- **27 fee flips**: 20 free → paid, 7 paid increases (details in README).
  Verified on live program pages (usdt0 `$25`, gmx `$50`).
- 1 new Cantina program, rejected (fee $30 > $5 cap).
- Morpho Midnight Adapter competition ends 3 Dec 2026, entry $30 — rejected.
- Lido Lend market: not activated.
- **0 candidates passed Mas's filter** — reported as-is, not padded.

## What still needs the Sprite to record

- The live-URL screen recording (needs the deployed Sprite — live since
  28 Nov 2026; no card was needed to create it).
- The `/connected` probe showing `mode: gateway` instead of `stub`.
- The `POST /scan` wake-on-request curl against the public Sprite URL.
