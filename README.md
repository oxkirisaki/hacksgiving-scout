# Bug-bounty scout — Hacksgiving 2026 entry

A personal agent that lives on a Fly.io Sprite and watches the bug-bounty
world while you sleep. Every scan it pulls the live directories
(Immunefi, Cantina, Remedy, HackenProof, Sherlock), diffs them against what
it saw last time, applies the hunter's intake filter, checks whether the
Lido Lend market activated on-chain, and remembers everything via
connectors. It never claims a finding — it surfaces **intake candidates**
for a human Day-1.

**Stack: Node 24, zero npm dependencies.** One code path runs locally and on
the Sprite; the only difference is env vars. No install step, no
supply-chain risk, no build step to break at 2 AM before a deadline.

## What it does

| Capability | Detail |
|---|---|
| Immunefi directory | Live RSC pull; unescape-until-marker + balanced-brace parse (naive splits silently drop records) |
| Cantina API | Bounties + competitions (entry fee is `entryFee`, not `submissionFee`) |
| Remedy + HackenProof | Full directories via bugbounty.fyi (never HackenProof's 10-card featured listing) |
| Sherlock | Live listings; $250 stake default noted — all fail the fee rule today |
| Lido Lend watch | `eth_call` on `eth.drpc.org`: `marketController` / `isSettlementEnabled` / `market` |
| Filter (Mas's rules) | Fee verified live ≤ $5 ($0 always OK; $1–$5 only for valid High/Critical); NOT Mantis; EVM smart contracts; clear payment; fresh-account rep gates flagged; severity bar by program age (new → Medium floor, old → High–Critical, non-obvious only) |
| Memory | Pinecone **LIVE** (index `scout-memory`, 128-dim, cosine, serverless) — one vector per run summary + one per candidate; verified: run vectors landing, `totalVectorCount` grows with every scan. Vectors are deterministic content-hash keys, not semantic embeddings (honest limit, see below) |
| Reports | Box **LIVE** — one markdown report per scan in the Box root, verified (e.g. `scan-20261128-113355.md`); local `data/reports/` stub when no gateway |
| Issues | GitHub connector **LIVE** (verified end-to-end: test issue #1 filed + closed via the gateway) — one issue per passing candidate (label `scout-candidate`); logged no-op stub when `GITHUB_REPO` is unset (no default repo — set `owner/repo` after creating the repo) |
| Brain | Groq via Custom API connector **LIVE** (`openai/gpt-oss-120b`, reasoning model) — wired into every scan: the model judges the run's material (new programs, fee flips, ending-soon) against the hunter's rules and ranks what deserves a human Day-1; verdict lands on the dashboard, in the report and in each issue. OpenRouter managed `:free` is a labelled fallback stub (not configured). Daily call budget (`SCOUT_DAILY_CALLS`, default 80) |
| Live probe | `GET /connected` — connector wiring + source statuses, honestly labelled |

## Run locally

```sh
node src/index.js          # dashboard on :8080, scan every 6 h + once at boot
node src/cli-scan.js       # one-shot scan, JSON to stdout
npm test                   # unit tests (filter rules, no network)
```

Endpoints: `GET /` (dashboard) · `GET /healthz` · `GET /api/state` ·
`GET /connected` · `POST /scan` (one scan now, synchronous; requires
`X-Scout-Trigger` header when `SCOUT_TRIGGER_SECRET` is set).

State lives in `data/` (JSON): `state.json` (baselines), `runs/`, `reports/`,
`memory.jsonl`, `connector-log.jsonl`. A seed baseline from 27 Nov 2026
(`data/baseline/`, from our own scout #4) lets the first live run diff
against a known state instead of against nothing.

## Deploy on a Sprite

See [deploy/README.md](deploy/README.md) — `sprite-env services`, **not**
Docker and **not** `fly deploy`:

```sh
./deploy/deploy.sh scout
```

Wake-on-request (Pattern A): the Sprite pauses ~30 s after idle and billing
stops, so an external trigger (VM cron) hits `POST /scan` every 1–2 h.
`SCHEDULER_ENABLED=false` on the Sprite. Connector gateway URLs come from
each connector's detail page (copy, don't construct); no raw provider keys
ever sit on the box.

## What a scan found on its first real run (28 Nov 2026, 01:14 WIB)

Live pull: **152 Immunefi, 77 Cantina bounties, 146 Cantina competitions,
47 Remedy, 60 HackenProof, 39 Sherlock IDs.** Lido Lend market: **not
activated** (controller `0x0`, settlement disabled).

**Headline: an Immunefi fee-flip wave.** 27 programs changed submit fee
since the 27 Nov 21:35 baseline — **20 flipped free → paid** (usdt0,
olympus, pancakeswap, dexeprotocol, aera, orca, aster, debridge, arkadiko,
bobanetwork, synthetix, xterio, beefyfinance, justlenddao, dhedge, obyte,
antefinance, trufin, ipor, unstoppablewallet) and 7 raised fees (gmx
$25→$50; optimism, arbitrum, zksyncera, hydration, zksync-os $50→$75;
alchemix-1 $10→$25). Verified on the live program pages themselves
(usdt0: `isPayToSubmit: true, payToSubmitFeeUsdc: 25`; gmx: `50`).
The fee-$0 pool shrank **54 → 34**. One new Cantina program appeared and
was correctly rejected (fee $30 > $5 cap). **0 candidates passed the
filter** — the honest result for this run. Full output:
[`demo/sample-run.json`](demo/sample-run.json).

Two bugs the verification run caught and fixed before this README was
written (see `data/runs/scan-20261127-1813.json` for the evidence):
1. Cantina seed baseline used Immunefi field names → 78 false fee flips.
   Fixed: per-source fee extraction in `src/store.js`.
2. Cantina competitions charge `entryFee`, not `submissionFee` → the
   Morpho Midnight Adapter comp looked free ($0). Fixed in
   `src/sources/cantina.js`; it is correctly rejected now (entry $30).

## Hacksgiving checklist

- [x] Runs on a Sprite (service registration in `deploy/`)
- [x] Uses ≥ 1 Sprites connector — **4 live**: GitHub (issues), Groq brain
      via Custom API connector (`openai/gpt-oss-120b`), Pinecone memory
      (`scout-memory`), Box reports — all granted `allow_all` to the scout
- [x] Built during Hacksgiving week (28 Nov 2026)
- [x] Code link: this repo
- [x] Demo: see [demo/README.md](demo/README.md) — video at `demo/demo.mp4`
      (v4, 66 s, 4 connectors + live verdict + fee-flip finding)
- [x] Sprite live URL: https://scout-b6272.sprites.app (created 28 Nov 2026,
      no card needed — $1 starter credit)
- [x] Connectors granted in the dashboard (human step — done 28 Nov 2026)
- [ ] Post on X tagging @flydotio (Mas, from his phone)
- [ ] Submit form before **11:59 PM Pacific Sun 29 Nov 2026**
      (≈ Mon 30 Nov 14:59 WIB) — https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform

## Honest limits

- The scout is **intake only**. It cannot prove a bug, and a candidate
  passing the filter is not a finding — a human Day-1 still decides.
- No published judging rubric exists for Hacksgiving; this entry is built
  for "visibly live + genuinely useful + connectors used meaningfully".
- Antigravity's subscription is **not** the runtime brain: it is unverified
  as an unattended headless service brain (interactive OAuth + keyring).
  Antigravity is dev-time (the coding agent on the Sprite); the runtime
  brain is Groq `openai/gpt-oss-120b` via the Custom API connector, **live**
  since 28 Nov 2026.
- Pinecone memory vectors are deterministic content-hash keys (128-dim),
  not semantic embeddings — the index stores what was found and when, and
  the scout never claims semantic search. Real embeddings are a follow-up,
  not claimed here.
- GitHub is a **live wired connector** (one issue per passing candidate,
  verified end-to-end with test issue #1).
- bugbounty.fyi parsing is best-effort (program-link regex on a
  client-rendered app); fee/KYC there are unverified and flagged as such.
- Sherlock's $250 stake is a platform default, not re-verified per program.
