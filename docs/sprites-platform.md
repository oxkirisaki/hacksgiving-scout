# Fly.io Sprites — Build-Ready Platform Reference

**Purpose:** research reference for the Hacksgiving 2026 entry — a bug-bounty scout agent
running on a Sprite. **READ-ONLY research** (28 Nov 2026, ~01:10 WIB). No account was
created, no signup performed, nothing installed, nothing paid.

**Event:** Hacksgiving 2026 — https://fly.io/hacksgiving/
**Deadline:** submissions due **11:59 PM Pacific, Sunday 29 Nov 2026** (= **Mon 30 Nov 2026,
~14:59 WIB**). Winners announced Tue 1 Dec 2026 by email.
**Prizes:** $5,000 total — Grand $2,500, 2nd $1,500, Weird Uncle Award $1,000.
**Hard requirements:** agent runs on a Fly.io Sprite + uses ≥ 1 Sprites connector. 1 entry per dev.
Project must be built during Hacksgiving week (23–29 Nov 2026).

**Our entry (for context):** bug-bounty scout agent — periodic scans of
Immunefi / Cantina / Remedy / HackenProof / Sherlock, detecting new programs, ending-soon
programs, fee flips, and Lido Lend market activation. Planned connectors: Pinecone (memory),
Box (reports). Planned model: Antigravity subscription, fallback Ollama connector.

**Signup email: `dkirisaki23@gmail.com`** — Mas's Gmail, already connected to the parent
agent (Gmail connector, account_id `b66f43e9c6c1450899175cefac934147`). This is the
`login_hint` for the auth.md agent-signup flow (§2.2). The parent agent can search/read
mail in this mailbox via the Gmail connector — that covers retrieving Fly.io's emailed
sign-in link/code. Mas never needs to share his Gmail password (standing rule); the
connector is already connected.

---

## 0. TL;DR — the build recipe

```sh
# 1. Install the Sprite CLI (local machine / VM)
curl https://sprites.dev/install.sh | bash        # puts `sprite` in ~/.local/bin
sprite --version

# 2. Authenticate — EITHER interactive login OR the auth.md agent flow (see §2.2)
#    auth.md uses login_hint dkirisaki23@gmail.com (Mas's connected Gmail)
sprite login                                      # opens browser, or prints URL

# 3. Create one Sprite, make it default
sprite create --skip-console scout
sprite use scout
sprite info                                       # prints its URL: https://scout-<org-id>.sprites.app

# 4. Make the URL public (default is token-only auth)
sprite config update --url-auth public

# 5. Get code onto the Sprite and run it as a service (from OUTSIDE via sprite exec)
sprite exec -- bash -c "cd /home/sprite && git clone <repo> scout && cd scout && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt"
sprite exec -- sprite-env services create scout \
  --cmd /home/sprite/scout/.venv/bin/python \
  --args "server.py" \
  --dir /home/sprite/scout \
  --http-port 8080

# 6. Verify
sprite exec -- sprite-env services get scout
sprite exec -- tail -n 50 /.sprite/logs/services/scout.log
curl https://scout-<org-id>.sprites.app/healthz

# 7. Connectors (dashboard, human step): Sprites → Connectors → Add connection
#    (Pinecone, Box, Ollama — see §5). Grant access by name prefix `scout`.
#    Inside the Sprite, call the gateway — NO Authorization header, NO raw keys.
#    Discovery: GET https://api.sprites.dev/v1/gateway/list
```

---

## 1. What a Sprite is

- A **persistent, hardware-isolated Linux microVM** (Firecracker, own kernel, own disk) on
  Fly.io, built for agents. Not a container, not a Fly Machine deploy — do **not** use
  `fly machine`, Fly Volumes, or `fly deploy` to manage a Sprite.
- **Specs:** 8 vCPUs, **100 GB** ext4 disk (NVMe cache + durable object-storage backing),
  memory sized/scaled by the platform (not configurable). Ubuntu 25.10 with Node.js, Python,
  Go, Ruby, Rust, Elixir, Java, Bun, Deno preinstalled.
- **Preinstalled coding agents:** Claude Code, Codex, Gemini CLI, **Antigravity (`agy`)**,
  Cursor, Pi, Grok. Bring your own model subscription.
- **Lifecycle:** active → warm (suspends after ~30 s idle; compute billing stops; wake in
  100–500 ms with process state preserved) → cold (memory dropped; wake in 1–2 s, processes
  restart fresh). Disk persists across all of it. Services restart on cold boot; anything
  started by hand in a shell does **not** survive a cold wake.
- **Billing (pay-as-you-go rates, same meter as the Free-plan allowance):**
  $0.0385 / active CPU-hour, $0.021875 / GB-hour RAM, **$0 while paused**,
  storage $0.50 / GB-mo hot, $0.02 / GB-mo cold. A Sprite that sleeps between scans costs
  ~nothing; a Sprite held awake 24/7 costs real money (see §3).
- **URL:** every Sprite has `https://<name>-<org-id>.sprites.app`, routed to port **8080**
  by default. A request wakes the Sprite. URL requires a Sprites token unless made public.
- **Checkpoints:** whole-filesystem snapshot in ~1 s; `sprite checkpoint create/list`,
  `sprite restore v4`. Last 5 checkpoints mount at `/.sprite/checkpoints`.
- **Management surfaces:** `sprite` CLI, Sprites REST API (`https://api.sprites.dev/v1`,
  OpenAPI 3.1, 44 operations), hosted MCP server (`https://sprites.dev/mcp`, `https://mcp.fly.io`),
  SDKs: `@fly/sprites` (JS), `sprites-py` (Python), `sprites-go` (Go), `sprites-ex` (Elixir).
- **Key docs:** https://fly.io/sprites/agent-ready.md (agent brief),
  https://docs.fly.io/sprites/ (docs index), https://docs.fly.io/llms.txt (full docs index).

## 2. CLI install + authentication

### 2.1 Install

```sh
curl https://sprites.dev/install.sh | bash        # macOS/Linux → ~/.local/bin/sprite
# Windows PowerShell: iwr https://sprites.dev/install.ps1 -useb | iex
sprite --help
```

### 2.2 auth.md agent signup flow (the flow Mas will use)

Source: https://fly.io/auth.md (read live 28 Nov 2026) and
https://docs.fly.io/getting-started/agent-sign-up. Fly.io supports the auth.md spec
(WorkOS), **`service_auth` only** — `anonymous` returns `anonymous_not_enabled`.

**Human steps (Mas):**

1. Email is already decided: **`dkirisaki23@gmail.com`** — Mas's Gmail, already connected
   to the parent agent (Gmail connector). Do NOT ask Mas for the email again, and NEVER
   ask for his Gmail password.
2. Agent registers → shows Mas **one link (`verification_uri`) + one 6-digit code (`user_code`)**.
3. Mas opens the link, confirms identity with **GitHub, Google, or an emailed sign-in link**.
   If he picks the emailed link, Fly.io sends it to `dkirisaki23@gmail.com` — the parent
   agent can retrieve it via the connected Gmail connector (search the mailbox, read the
   link); nothing for Mas to forward.
   If no Fly.io account exists for that email, this step **creates one** (he names it there).
   No password is set.
4. Mas types the 6-digit code and clicks **Claim account** (or **Connect agent** if he
   already had an account).
5. Done. The agent collects its credentials and goes back to work.

**Agent steps (exact HTTP):**

```
Step 1 — Discover:
  GET https://fly.io/.well-known/oauth-authorization-server
  Read token_endpoint, revocation_endpoint, and the `agent_auth` block.
  No `agent_auth` block → agentic registration is off; use another method.

Step 2 — Register:
  POST https://fly.io/agent/identity
  Content-Type: application/json
  {"type": "service_auth", "login_hint": "dkirisaki23@gmail.com"}
  Response: `claim_token` + `claim` block {user_code, verification_uri, expires_in, interval}.
  Keep claim_token until credentials are saved, then discard it.
  400 service_auth_not_enabled → registration not open for that address.
  429 rate_limited → wait and retry later.

Step 3 — Claim (poll every `interval` seconds):
  POST https://fly.io/oauth2/token
  Content-Type: application/x-www-form-urlencoded
  grant_type=urn:workos:agent-auth:grant-type:claim&claim_token=<clm_...>
  `authorization_pending` → keep waiting. `slow_down` → add 5 s.
  `expired_token` → code expired; POST /agent/identity/claim
                     {"claim_token": ..., "email": ...} for a new code/link.
                     410 claim_expired / 401 invalid_claim_token → restart at Register.
  `invalid_grant` → claim_token unknown or user revoked.
  IMPORTANT: once the user types the code, the agent has **10 minutes** to collect
  credentials or the claim ends.

Step 4 — Save the token response immediately. It contains:
  - access_token: full `FlyV1 fm2_...` string, valid 24 h. Use as FLY_API_TOKEN
    for flyctl, or `Authorization: Bearer <access_token>` vs https://api.machines.dev/v1.
  - sprites_token + sprites_api: Sprites token, valid 24 h.
    `Authorization: Bearer <sprites_token>`; sprites_api already ends in /v1,
    so list Sprites with GET {sprites_api}/sprites.
  - identity_assertion + assertion_expires: keep to refresh.
  Store in a file only the agent can read (chmod 600), OUTSIDE any repository.
  Never print/log/commit tokens.

Step 5 — Refresh (before 24 h pass, or on 401):
  POST https://fly.io/oauth2/token
  Content-Type: application/x-www-form-urlencoded
  grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=<identity_assertion>
  Returns fresh access_token + sprites_token. Up to 5 concurrent tokens; a 6th
  retires the oldest. 429 → wait. invalid_grant → user revoked / account closed /
  assertion expired → restart at Register.

Revoke: POST https://fly.io/oauth2/revoke with token=<access_token>.
```

### Who does what — Mas vs agent (Gmail-connected split)

| Step | Who | How |
|---|---|---|
| Register (`POST /agent/identity`, login_hint `dkirisaki23@gmail.com`) | **Agent** | One HTTP call; no human action. |
| Show `verification_uri` + 6-digit `user_code` | **Agent** | Message to Mas (the auth.md doc's own template). |
| Open the claim link | **Mas on his phone, OR parent via live-browser task** | Normal Fly.io page; Mas can do it himself in ~1 min, or the parent drives it through the live browser. |
| Confirm identity (GitHub / Google / **emailed sign-in link**) | **Mas, or agent-assisted** | Emailed link goes to `dkirisaki23@gmail.com` — the parent agent retrieves it via the connected Gmail connector (search the mailbox, read the link). No password needed. GitHub/Google confirmation happens in Mas's own browser. |
| Type the 6-digit `user_code` + click **Claim account** (or **Connect agent**) | **Mas in his browser, OR parent via live-browser task** | Code is typed into the claim page only. Never paste it into chat, a file, or anywhere else. |
| Poll `POST /oauth2/token`, save credentials (`chmod 600`, outside any repo) | **Agent** | 10-minute window after the code is entered. |
| Refresh tokens (24 h cycle, up to 30 days) | **Agent** | Automatic via `identity_assertion`. |
| **Add a credit card (Free plan $5/month + $30 Sprites credit)** | **MAS ONLY** | In the Fly.io dashboard billing settings. The agent cannot add a payment method and must not ask for card details. Without a card: $1 credit, 7 days, and third-party tests report Sprite creation may be refused. With a card: $5/month + $30 Sprites credit. **This is the one hard human gate before a Sprite can be created.** |

Note: the 6-digit `user_code` is shown to Mas once (per the auth.md template) and typed into the claim page; it is not a password and must not be stored.

**Scope of agent credentials:** the agent's **personal organization only** — apps, Machines,
volumes, secrets, deploys, Sprites. It **cannot** change org members or billing. On the
tokens page it shows as **"Agent (auth.md)"**; revoking any of its tokens cuts it off
(Fly.io access stops at once; Sprites access ends within 24 h). Credentials last 24 h and
the agent renews them itself for up to 30 days.

**Alternative auth paths (if auth.md is unavailable):**
- Interactive: `fly auth login` / `fly auth signup` (browser flow), session in `~/.fly/config.yml`.
- `sprite login` (browser or printed URL), `sprite auth setup --token <token>` (CI; token
  created by the human at `https://fly.io/dashboard/<org-slug>/sprites/tokens`).
- Scoped flyctl tokens: `fly tokens create deploy -a <app> --expiry 48h` (narrowest scope
  that does the job; default expiry is 20 years — always set `--expiry`).
- MCP: `claude mcp add --transport http sprites https://mcp.fly.io` (browser OAuth, scopes
  `sprites:read` / `sprites:write`).

## 3. Free plan — limits and cost math

Source: https://docs.fly.io/about/free-plan and https://fly.io/pricing/ (read live 28 Nov 2026).

| Item | Free plan |
|---|---|
| Monthly usage credit | **$5 / month** (with a card); resets on the 1st |
| Without a card | **$1 one-time credit, expires after 7 days** |
| Machines | up to **3**, no performance Machines |
| Sprites | up to **3** |
| Volumes | up to 5 GB each |
| Members | 1 (cannot invite others) |
| Managed Postgres | 1 cluster, $4 Developer plan (paid from the $5) |
| Support | community |
| New orgs with a card | also get a **$30 Sprites credit**, used before the $5 |

**Cost traps:**
- **Cross $5 → auto-moves to Pay As You Go and keeps running, but the $5 allowance is
  removed and the entire month is billed from $0** (not just the overage). One card can be
  on only one org's Free plan.
- When the $1 is used up / expires, no new resources can be created until a card is added;
  Fly.io may stop/delete Machines, Volumes, Postgres and Sprites after a short grace
  period (app shells remain).
- **Card:** the pricing page says "Credit card required" for the $5/month tier; the docs
  page says no card is needed for the $1 starter credit. Third-party live tests (25 Nov)
  report the `sprite` CLI refusing to issue a token without a card on file. **Plan: Mas
  adds a card; do not assume the $1 no-card path is enough to create a Sprite.**
- **Scout cost sketch:** 1 Sprite, mostly paused, woken by a scan trigger a few times a
  day → well inside $5. A Sprite held awake 24/7 at 8 vCPU would blow past $5 fast
  ($0.0385/CPU-hr × 8 × 24 h ≈ $7.39/day at full CPU — actual active-CPU billing is lower
  since idle CPU isn't billed, but **do not hold the Sprite awake 24/7**; see §4.3).

## 4. Services, HTTP, and keeping a scheduled scout alive

### 4.1 `sprite-env services` (inside the Sprite)

`sprite-env` ships in every Sprite and talks to the runtime's management socket. A service
is a process the runtime owns: starts at boot, restarts on crash, receives the Sprite URL's
HTTP traffic. **Only one service can own the HTTP port** (second one fails
`409: another service already has an HTTP port configured`).

```sh
# Create (run from outside via sprite exec, or inside the Sprite directly)
sprite exec -- sprite-env services create scout \
  --cmd /home/sprite/scout/.venv/bin/python \
  --args "server.py" \
  --dir /home/sprite/scout \
  --env "PORT=8080" \
  --http-port 8080
# --cmd = binary ONLY. Arguments go in --args, comma-separated.
# --env = comma-separated K=v. --dir = working dir. --needs <svc,...> = start-after deps.
# --duration 30s = stream startup logs longer (default 5s). --no-stream = return at once.

# Manage
sprite exec -- sprite-env services list
sprite exec -- sprite-env services get scout        # definition + live state (restart_count)
sprite exec -- sprite-env services start scout
sprite exec -- sprite-env services stop scout       # STOP IS STICKY — stays stopped
sprite exec -- sprite-env services restart scout    # (signal TERM = crash = auto-restart)
sprite exec -- sprite-env services delete scout     # removes definition, NOT the logs

# Logs (no systemd, no journalctl)
sprite exec -- tail -n 50 /.sprite/logs/services/scout.log
# create/start/restart stream the first seconds of output as NDJSON; a service that
# dies on startup fails in front of you instead of silently.

# Env vars for a service / Sprite
sprite-env env set KEY=value        # inside the Sprite
```

**Reference examples (public entries, structure only):**
```sh
# uncle-odds (Bun): sprite-env services … --http-port 8080; SQLite on persistent disk
# leakwatch (Python venv):
sprite-env services create leakwatch --cmd "$HOME/leakwatch/.venv/bin/leakwatch" \
  --args serve --dir "$HOME/leakwatch" --http-port 8080
# slack-bot example:
sprite-env services create slack-bot --cmd node --args server.js --http-port 8080
```

**Lifecycle semantics:** warm wake (100–500 ms) resumes the process mid-thought; cold boot
(1–2 s) restarts every service fresh in dependency order (`--needs`); crash → auto-restart
(climbing `restart_count` in `get` = crash loop — read the log). A service does **not**
prevent the Sprite from pausing; a quiet service doesn't hold it awake. A service actively
handling HTTP counts as activity.

**Serving HTTP:** Sprite proxy routes the Sprite URL to port 8080 by default; a service
with `--http-port` changes the target port and **auto-starts on incoming requests**
(wake-on-request). If the service isn't running when a request arrives, the proxy starts it
first, then forwards. URL auth: token-only by default; make public with:
```sh
sprite config update --url-auth public     # anyone with the URL
sprite config update --url-auth sprite     # back to token-only (default)
# (older form seen in examples: `sprite url update --auth public -s <name>`)
```

### 4.2 Running commands / sessions

```sh
sprite exec -- ls -la                       # blocks until done, returns stdout+stderr
sprite exec -s scout -- bash -c "cd /home/sprite && git clone <repo>"
sprite exec --tty -- npm run dev            # detachable TTY; Ctrl+\ to detach
sprite sessions list
sprite sessions attach <id>
sprite console -s scout                     # interactive shell on the Sprite
sprite proxy 5432                            # Sprite's 5432 at localhost:5432
sprite proxy 3001:3000
sprite checkpoint create --comment "before X"
sprite checkpoint list
sprite restore v4
sprite destroy -s scout                     # only with the human's say-so
```

REST equivalent (Sprites API — `Authorization: Bearer $SPRITES_TOKEN` vs
`https://api.sprites.dev/v1`):

```sh
# Create a Sprite
curl --fail-with-body -X POST https://api.sprites.dev/v1/sprites \
  -H "Authorization: Bearer $SPRITES_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"scout"}'                       # 201 Created + Sprite JSON metadata

# Non-interactive exec (args as repeated `cmd` params; response is octet-stream:
# 01 = stdout, 02 = stderr, final 03 00 = exit 0 — HTTP 200 alone means nothing)
curl --fail-with-body -X POST \
  'https://api.sprites.dev/v1/sprites/scout/exec?cmd=echo&cmd=hello' \
  -H "Authorization: Bearer $SPRITES_TOKEN" --output exec-output.bin

# Services from outside: same operations at /v1/sprites/{name}/services
# (see Services API reference: https://docs.fly.io/sprites/api)
```

### 4.3 Keeping a scheduled scout alive — the critical design decision

A service does **not** keep a Sprite awake, and a quiet Sprite pauses ~30 s after going
idle. A periodic scanner therefore needs one of these patterns:

**Pattern A — wake-on-request (RECOMMENDED for the scout, cheapest):**
- The scout is a service with `--http-port 8080` exposing `POST /scan` (runs one scan
  synchronously, returns the report) and `GET /` (dashboard) + `GET /healthz`.
- An **external trigger** hits the URL on schedule: the parent agent's own cron on the VM
  (`curl https://scout-<org-id>.sprites.app/scan` every 1–2 h), or any external scheduler.
- Inbound request wakes the Sprite (1–2 s cold), the proxy auto-starts the service, the
  scan runs, the Sprite pauses again when idle. Compute is billed only while awake.
- URL must be public (`sprite config update --url-auth public`) or the trigger must present
  a Sprites token. The scan endpoint should require its own shared-secret header so the
  public URL can't be abused to burn compute.
- Downside: if the external trigger dies, no scans. Mitigation: the parent cron already
  exists (daily scan 08:02 WIB) — reuse that machinery.

**Pattern B — Tasks API heartbeat (only while a scan is actively running):**
- The Tasks API holds the *current run* alive. Calls go to the management socket
  `/.sprite/api.sock` (plain HTTP, JSON, virtual host `sprite`); inside a Sprite,
  `sprite-env curl` is the shorthand.
```sh
sprite-env curl -X POST /v1/tasks -d '{"name": "scan-run", "expire": "1h"}'
# max lifetime per task = 1 hour; refresh before expiry (heartbeat)
sprite-env curl -X GET /v1/tasks        # verify: task listed with future expires_at
sprite-env curl -X DELETE /v1/tasks/scan-run
```
- Heartbeat pattern: 5-minute expiry refreshed every minute; deleted on exit. If the
  process crashes, the task expires on its own and the Sprite pauses.
- **Do NOT run a 24/7 heartbeat** — that holds the Sprite awake and billing continuously
  (see §3 cost math). Use it only *inside* a scan: service starts → registers a task →
  scan finishes → deletes the task → Sprite pauses. Compose: service (survives cold boot)
  + task (holds the current run) — the documented pattern is "a service launches the agent
  at boot, the agent registers a task while it works, the task expires when the work is
  done".
- Source: https://docs.fly.io/sprites/keeping-sprites-running

**Pattern C — Fly Machine cron (alternative, not a Sprite):** a Fly Machine with a cron
that calls the Sprite URL. Same wake-on-request mechanics as A, but the scheduler itself
lives on Fly. Costs a Machine slot (Free plan allows 3). Only if the VM cron is
unavailable.

## 5. Sprites connectors

Source: https://docs.fly.io/sprites/concepts/connectors (updated 2026-11-23).

### 5.1 The model (same for every connector)

A connector has three pieces:
1. **Credential** — OAuth token, your own API key (BYOK), or a managed provider. Stored
   **encrypted in your Fly.io organization; never returned by the API**.
2. **Access policy — deny-by-default.** A new connector refuses every Sprite until you
   grant access: by **name prefix** (e.g. `scout-` matches `scout-1`), by **Sprite labels**
   (Sprite must carry ALL listed labels), or **allow-all** (flagged as broad; use
   sparingly). Name prefix + labels combine (both must match); allow-all overrides.
   The dashboard's **Authorized Sprites** list updates live so you can verify before saving.
3. **Gateway endpoint:** `https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>`
   — the Sprite calls this URL; the gateway authenticates the call using the requesting
   Sprite's identity, checks the policy, and forwards to the provider **with the stored
   credential attached**. The Sprite never holds the provider token; it only knows the
   connector ID and the gateway URL.

**Calling rules:**
- **No `Authorization` header** — the gateway identifies the calling Sprite from Fly.io's
  request signature. Whatever path you append after the connector ID is forwarded.
- **Calls only work from inside a running Sprite** — not from a laptop or CI
  (`401 unauthorized` from the gateway = the request didn't arrive with valid Fly.io
  identity headers).
- The connector detail page shows the **exact gateway URL** for each connector — don't
  construct it by hand. The **Gateway Playground** on the detail page fires a real request
  from any of your Sprites without writing code.
- **Discovery (runtime, zero hard-coding):**
  `GET https://api.sprites.dev/v1/gateway/list` — returns which providers are connected
  (with `gateway_base_url` and `usage_snippet`) and which are available but not set up
  (with `setup_url`). The pre-installed `sprite-api-gateway` skill (Claude Code, Cursor,
  Codex, Gemini) uses this so a coding agent can discover connectors in plain language.
  Public entries (uncle-odds, snorecenter) use exactly this discovery at runtime.
- **Endpoint allow/block lists:** exact paths or trailing-wildcard prefixes
  (`/repos/*`, `/*`). If an allow-list is set, only matching paths pass; **block rules are
  checked before allow rules**.
- **Common errors:** `403 "connection denies all sprites by default"` → no access policy
  or policy doesn't match the calling Sprite. `403 "endpoint not allowed"` → path blocked
  or not on the allow-list. `401` → call didn't come from inside a Sprite.
- **Setup (dashboard, human step):** org → **Sprites → Connectors → Add connection**.
  GitHub = OAuth consent screen. OpenRouter = BYOK or one-click managed. Custom API = base
  URL + token + where the token goes (header / query / URL path) + optional test request.
  New connectors appear immediately but are **dormant until access is granted**.
- **Automating:** `GET /v1/oauth/connections` (list), `GET /v1/oauth/connections/:id`,
  `DELETE /v1/oauth/connections/:id` (immediately revokes access; credential destroyed,
  unrecoverable — OAuth must be re-authorized). Custom API test without saving:
  `POST /v1/oauth/connections/custom_api/test`. Update:
  `PUT /v1/oauth/connections/custom_api/<id>`. Custom API names are unique per org.
- **URL gotcha (fixed Jul 2026, verify if anything 404s):** the UI once showed
  `https://gateway.sprites.dev/v1/<provider>/<id>` (404). Correct form is
  `https://api.sprites.dev/v1/gateway/<provider>/<id>`.

### 5.2 Ollama connector (model fallback — VERIFIED, recommended brain)

Source: https://ollama.com/blog/fly-io-sprites (13 Oct 2026).
- Setup: dashboard Sprites → Connectors → add **Ollama** with your Ollama API key (BYOK;
  Fly encrypts it, never returns it). Access Configuration: pick Sprites (label / name
  prefix / all) → save → **Test reachability** next to a Sprite.
- Gateway: `https://api.sprites.dev/v1/gateway/ollama/<connection_id>/v1/chat/completions`
  (OpenAI-compatible). Python:
```python
from openai import OpenAI
client = OpenAI(
    base_url="https://api.sprites.dev/v1/gateway/ollama/<connection_id>/v1",
    api_key="unused",   # any value; the gateway adds the real key
)
r = client.chat.completions.create(model="glm-5.3", messages=[...])
```
- Ollama's native `/api/*` routes also work through the gateway.
- Named cloud models: `kimi-k3`, `glm-5.3`, `deepseek-v4.1-flash`.
- Sprites ship a skill telling Claude Code / Cursor / Codex / Gemini CLI about Ollama — if
  the Sprite has access, the coding agent can use Ollama models with no setup.
- Key point for us: the agent in the Sprite **can't leak the key** (it never has it), and
  calls only work from inside a Sprite.

### 5.3 Pinecone connector (planned: scout memory)

Source: Fly.io changelog "Another batch of Sprites connectors" (Nov 2026) + public entries.
- Capabilities (per changelog): "Reads, writes, and queries vectors in a Pinecone index
  by name, and generates embeddings or reranks results with Pinecone's hosted models."
- Setup: BYOK — paste your Pinecone API key in the dashboard connector (Pinecone account
  needed; serverless free tier exists — create the account + API key + index in the
  Pinecone console first).
- Gateway routes seen in the wild (snorecenter, live): `POST /rerank`
  (model `bge-reranker-v2-m3`), `POST /indexes/<name>/query`, upsert to
  `/indexes/<name>/upsert` when a matching-dim index exists. Exact paths come from the
  connector detail page — copy them, don't guess.
- **Caveat (forum, 26 Nov 2026):** Pinecone **index-create permissions were missing** from
  the connector and a fix was "to be released sometime tomorrow" (i.e. ~27 Nov). Status
  after that is unverified — **create the index in the Pinecone console first**; don't
  rely on the connector to create it.
- Access policy: name prefix `scout-` (same pattern as uncle-odds' `uncle-*`).

### 5.4 Box connector (planned: scout reports)

Source: Fly.io community "More Sprites Connectors: Nebius, Box, and Nscale" + forum thread
"Box connector: enable file upload and version endpoints?" (26–27 Nov 2026).
- Setup: OAuth — connect your Box account in the dashboard (Box free account works for
  basic storage; versions may be gated to paid Box plans).
- Capabilities: manage files in a Box account, incl. downloading to the Sprite.
- **Upload path gotcha (verified in the forum thread):** uploads go to
  `upload/files/content` (new file) and `upload/files/{id}/content` (new version) **through
  the gateway — NOT `2.0/files/content`** (that returns 403 "endpoint is not supported").
  Send `attributes` before `file` in the multipart body.
- Other routes: `GET /2.0/folders/0/items` (list), `GET /2.0/files/{id}/versions`
  (was 403, fix shipped ~27 Nov 2026 — retest live).
- Hearth uses Box for versioned docs/PDFs/spreadsheets — same pattern we need for reports.

### 5.5 TypeSafe AI / Jev connector (optional: decision calibration)

Source: https://fly.io/sprites/jev/
- Setup: dashboard → Sprites → Connectors → Add connector → pick **TypeSafeAI** → paste
  your TypeSafe API key (BYOK). Grant access by name prefix / labels / all, then **Test**
  on a matching Sprite. Available to every org (no rollout flag).
- Call: `POST /v1/decide` through the gateway; returns typed decisions with confidence
  scores. The SDK inside the Sprite calls the gateway; the gateway adds the real key.
- Use-case for us: calibrating "is this a real new program / real fee flip?" decisions
  with a confidence threshold (events under threshold → human review). Optional, not
  load-bearing.

### 5.6 OpenRouter managed connector (model fallback #2 — VERIFIED)

- **Managed connector:** no OpenRouter signup needed — enable with one click in the
  dashboard; usage is included in the Sprites plan and billed alongside everything else
  (Usage strip on the detail page: spend last 24 h / 7 d / 30 d). Behaves exactly like a
  BYOK connector (access policy + Gateway Playground still apply).
- LeakWatch uses it with `:free` models only, so a $0 OpenRouter account works for BYOK
  too. Uncle-odds switches to it with env `UNCLE_CONNECTOR=openrouter`.
- If Ollama is unavailable, this is the zero-setup model path.

### 5.7 Custom API connector (escape hatch)

- For any token-authenticated HTTP API without a dedicated connector: provide `name`,
  `base_api_url`, `access_token`; `auth_method` = `header` (default,
  `Authorization: <prefix> <token>`, prefix default `Bearer`) / `url_path` (substitute
  `{token}`) / `query_param` (default `api_key`) / `custom_header` (default `X-Api-Key`).
- Test a credential without saving: `POST /v1/oauth/connections/custom_api/test`.
- Note: our scout's data sources (Immunefi directory, Cantina API, bugbounty.fyi, public
  RPCs) are **public, keyless HTTP** — they do NOT need a connector; call them directly
  from the Sprite. A Custom API connector is only needed if a source ever requires a key.

### 5.8 Env vars the service receives

- Set at service creation: `--env "K=v,..."` (comma-separated). `sprite-env env set K=V`
  sets Sprite-level env. **Never put raw provider keys in service env** — that defeats
  the connector model; the only secrets on the box should be the gateway connection IDs
  (public identifiers, not credentials) and the scout's own shared-secret header for the
  `/scan` trigger endpoint.
- Model/config selection follows the uncle-odds pattern: env vars pick connector + model
  (`UNCLE_CONNECTOR`, `UNCLE_MODEL`, `UNCLE_DAILY_CALLS` = daily model-call budget).
  Mirror it: `SCOUT_CONNECTOR=ollama|openrouter`, `SCOUT_MODEL=glm-5.3`,
  `SCOUT_DAILY_CALLS=<budget>`.

## 6. Antigravity on the Sprite — VERIFIED vs UNVERIFIED

### 6.1 What is verified

- **Antigravity is preinstalled on Sprites.** Hacksgiving page: "every Sprite comes with
  Claude Code, Codex, Gemini CLI, Antigravity, Cursor, Pi and Grok already installed."
- **The binary is `agy`** (Antigravity CLI). Install (if ever needed):
  `curl -fsSL https://antigravity.google/cli/install.sh | bash` → `~/.local/bin/agy`;
  `agy --version`; `agy update`.
- **Auth model (Google Antigravity docs, read live):** unified auth across Antigravity App,
  CLI, IDEs, SDK. Personal Google account → **browser OAuth** (Free/Pro/Ultra plan).
  `agy` on first run looks for a saved session in the OS keyring (Linux Secret
  Service/dbus); if found, silent sign-in; if not, opens the default browser.
- **Remote SSH OAuth flow (documented):** over SSH the CLI detects the remote environment,
  prints an authorization URL → paste it into a local browser → sign in → browser shows
  an alphanumeric authorization code → paste the code back into the remote terminal.
  (Same shape as the Fly auth.md flow, but for Google.)
- **Headless mode exists:** `agy -p "prompt"` runs one prompt and exits (scriptable).
- **Headless auth paths (documented):**
  - **Gemini API key:** set `modelProvider` to `gemini` in
    `~/.gemini/antigravity-cli/settings.json` + `export GEMINI_API_KEY=<key>` (create in
    Google AI Studio). CLI skips sign-in; header shows "Gemini API key". `/logout` has no
    effect. — **This needs a Gemini API key, NOT the Antigravity subscription.**
  - **Application Default Credentials:** `gcloud auth application-default login
    --project {GCP_PROJECT}` + `export AGY_ADC_AUTH=true` (or `enableAdc` in
    `~/.gemini/config/config.json`). — Needs a GCP project, not a consumer subscription.
- **Antigravity as a Sprites *client* (different direction):** the
  `superfly/sprites-antigravity-plugin` (`agy plugin install
  https://github.com/superfly/sprites-antigravity-plugin`) lets Mas's *local* Antigravity
  manage Sprites via MCP (`/mcp` → browser OAuth; commands `/sprites:list`, `/sprites:new`,
  `/sprites:run`, `/sprites:checkpoint`, `/sprites:service`, `/sprites:cleanup`). This is
  for driving Sprites FROM Antigravity, not for running a model INSIDE a Sprite.

### 6.2 What is UNVERIFIED — and the recommended architecture

- **UNVERIFIED: whether an Antigravity *subscription* (Google account OAuth) can power an
  unattended headless service inside a Sprite.** The documented subscription path is
  interactive browser OAuth with tokens in the OS keyring. A Sprite service runs
  non-interactively, survives cold boots, and has no browser. Whether `agy`'s keyring
  session persists on the Sprite's disk across cold boots, and whether a service process
  can use it without a TTY, was **not found in any doc**. Do not assume it.
- **UNVERIFIED: `agy` as a *runtime brain* for a plain program.** `agy` is an interactive
  coding agent (reads/writes files, runs shell commands, keeps context). Our scout is a
  plain Python/Node program that needs chat-completions-style calls. Driving it via
  `agy -p` subprocess calls is unproven, slow, and stateful in ways a service doesn't want.
- **RECOMMENDED (verified paths):** the scout's runtime brain = **Ollama connector**
  (§5.2) primary, **OpenRouter managed connector** (§5.6) fallback — both zero-key,
  headless, documented, and directly callable over HTTP from a service. Antigravity's role
  is **dev-time**: the coding agent Mas (or the build agent) uses *on* the Sprite to write,
  test, and deploy the scout (that is what "preinstalled" is for), authenticated once
  interactively via `sprite console` + the SSH OAuth flow. Keep the two roles separate in
  the README and the demo — judges care that a connector is used; the model brain going
  through the Ollama connector *is* a connector use.
- If the build track wants to attempt the Antigravity-subscription-as-brain path, the
  verification step is: `sprite console` → run `agy` → complete the SSH OAuth flow with
  Mas's Google account → `agy -p "say hi"` → cold-restart the Sprite → `agy -p "say hi"`
  again. If the second call works with no browser, the session persists and the path is
  viable. **Do not build the scout on this path until that test passes.**

## 7. Reference structures (patterns only — DO NOT copy their code)

### 7.1 uncle-odds (mtulp/uncle-odds, Hacksgiving entry, public)

- Layout: `src/` (server), `deploy/` (`deploy.sh <sprite-name>`), `docs/` (incl.
  `docs/demo/uncle-odds-demo.mp4`), `test/`, `package.json`, `bun.lock`, `tsconfig.json`,
  `README.md`, MIT license. Bun runtime. SQLite on the Sprite's persistent disk for
  state (calls, receipts, grudges).
- Service: Bun service registered with `sprite-env services … --http-port 8080`; Sprite
  sleeps for free, wakes on request.
- Model: plain tool-calling loop, OpenAI-compatible chat completions, max 8 steps per
  question, **daily model-call budget** (env `UNCLE_DAILY_CALLS`, default 80). Brain behind
  a **Custom API connector** named `workers-ai` (Cloudflare Workers AI
  `@cf/qwen/qwen3.8-27b`), discovered at runtime via `GET /v1/gateway/list`, called with
  Sprite identity; **access policy: name prefix `uncle-*`, only `/v1/chat/completions`**.
  Env `UNCLE_CONNECTOR=openrouter` switches to the OpenRouter connector.
- Endpoints: `GET /` (the table), `POST /ask {"q": "…"}`, `POST /dinner`, `GET /api/state`,
  `GET /healthz`.
- Local dev: `LLM_BASE_URL=http://localhost:8317/v1 LLM_API_KEY=<redacted> UNCLE_MODEL=… bun
  src/server.ts` — the same code runs locally against any OpenAI-compatible endpoint and
  on the Sprite against the gateway. **Copy this pattern: one code path, env-selected
  backend.**
- Live: https://uncle-odds-b4njb.sprites.app

### 7.2 Hearth (Fly community forum, 25 Nov 2026)

- One Sprite, **7 connectors**, 0 secrets on disk. Pinecone = memory (cross-language
  recall); Box = versioned files (docs, PDFs, spreadsheets, decks, web Pages); Exa = web
  search; Browserbase = real browser; AgentMail = email in/out; Vocal Bridge = voice calls.
- Recurring tasks while the user sleeps; **asks before it sends, spends, posts, or deletes
  anything** (Approve / Edit / Decline) — a good trust pattern to mirror for any action
  the scout takes beyond read-only scanning (our scout is read-only, so this is moot for
  v1, but worth stating).
- "Add a connector in the dashboard, hit rescan, and Hearth just… knows how to use it.
  Home probes each one live, so it never claims a connector works when it doesn't." —
  **copy the `/connected`-style live probe endpoint** (snorecenter has the same at
  `/connected` / `/connected?format=json`): it proves to judges that connectors are really
  wired, not just declared.
- Gotchas learned: Box uploads → `upload/files/content` (not `2.0/files/content`);
  Browserbase needs the connection ID in the path (org-level path 404s).
- Every connector on its free tier → "a personal agent costs about nothing to run."

### 7.3 LeakWatch (alhaiqi/leakwatch, Hacksgiving entry, public)

- Python, venv, `pyproject` install (`python3 -m venv .venv`, `.venv/bin/pip install -e
  '.[dev]'`), `leakwatch doctor` self-check (every line ✅), `leakwatch register-webhook`.
- Setup order worth copying: (1) `sprite create leakwatch-dev` — **Sprite name starts
  with the project name** so the connector name-prefix policy matches; (2) dashboard
  connectors GitHub (OAuth, scope `repo`) + OpenRouter, each with access policy
  **name prefix = `leakwatch`**; (3) `sprite config update --url-auth public -s
  leakwatch-dev` so GitHub can deliver webhooks (note: CLI inside the Sprite isn't logged
  in — run sprite commands where the CLI *is* logged in, usually the laptop/VM);
  (4) service create with `--dir`; (5) `doctor` check.
- Model: LLM **through the OpenRouter connector, `:free` models only**.

### 7.4 SnoreCenter (itsolaph/snorecenter, public)

- Node 24, zero runtime deps, port 8080. Dynamic gateway discovery from
  `GET https://api.sprites.dev/v1/gateway/list`, **zero `Authorization` headers from Node**.
- Connector table in the README (connector / live status / role / gateway route) — copy
  this as documentation practice: it makes the connector use auditable at a glance.
- `src/connectors.mjs` = dynamic discovery module; per-connector auto-discovery at runtime
  ("wired when attached"). Live proof endpoint `/connected`.

## 8. Official repos / skeleton sources (GitHub-first)

| Repo / package | What it is |
|---|---|
| `github.com/superfly/sprites-js` (`@fly/sprites` npm, v0.2.3) | Official JS SDK for the Sprites API |
| `pypi: sprites-py` (v0.7.2) | Official Python SDK |
| `github.com/superfly/sprites-go` (v0.2.1) | Official Go SDK |
| `superfly/sprites-ex` (v0.2.4) | Official Elixir SDK |
| `github.com/superfly/sprites-antigravity-plugin` | Antigravity → Sprites MCP plugin (`agy plugin install <url>`) |
| `github.com/superfly/sprites-claude-plugin` | Claude Code → Sprites plugin |
| `github.com/superfly/sprites-codex-plugin` | Codex → Sprites plugin |
| `github.com/superfly/skills` | `fly` + `brand` agent skills (`fly skills install`; Antigravity dir `~/.gemini/config/skills`) |
| `github.com/superfly/pi-sprites` | Pi → Sprites package (`pi install git:github.com/superfly/pi-sprites`) |
| `github.com/superfly/herdr-sprites-plugin`, `superfly/orca-sprites` | Other agent harnesses → Sprites |
| `github.com/usetemi/skills` (`skills/fly-io/references/sprites.md`) | Community skill: Sprites CLI/API reference (not official; useful cross-check) |
| `github.com/kylelundstedt/dotfiles` (`agents/.agents/skills/sprites-dev/SKILL.md`) | Community skill: remote Sprite management via CLI |
| `github.com/mtulp/uncle-odds`, `github.com/alhaiqi/leakwatch`, `github.com/itsolaph/snorecenter` | Public Hacksgiving entries — structure reference only |

**No official "skeleton repo" for a Sprite service was found** — the official pattern is the
docs + SDKs above, plus the entry READMEs in §7. Start from the uncle-odds *layout*
(`src/` + `deploy/` + `docs/` + `test/`) and the agent-ready.md command sequence, not from
any copied code.

## 9. Submit checklist

**Form (verified by opening it):**
https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform

Fields (all `*` required unless noted):
1. Your name *
2. Email address *
3. The email on your Fly.io account, if different from the one above
4. What is your agent called? *
5. What does your agent do? A sentence or two is perfect. *
6. Which Sprites connector (or connectors) did you use? *
7. Link to your code *
8. Link to your demo *
9. Link to your post on X, Bluesky, LinkedIn, or Reddit (the one where you tagged @flydotio) *
10. Is there anything else you'd like the judges to know?
- Form header: "Submissions are due by **11:59 PM Pacific on Sunday, November 29**. We'll
  announce the winners on Tuesday, December 1." + "your agent needs to run on a Fly.io
  Sprite and use at least one Sprites connector."

**Share step:** post the agent on **X, Bluesky, LinkedIn, or Reddit** with a short demo,
tag **@flydotio**. "Video demos always earn 'bonus points,' but won't actually affect your
score." (Mas posts from his phone — same pattern as before: build track prepares caption +
demo, Mas posts, returns the post URL.)

**Rules (from the Hacksgiving page):** runs Mon 23 – Sun 29 Nov 2026; project must be built
during Hacksgiving week; must be an agent that runs on Fly.io Sprites using ≥ 1 connector;
Fly.io account required; any AI tools allowed to help build; 1 entry per dev; must follow
the Fly.io Terms of Service; "Our judges will pick the winners of all three prizes."

**Judge criteria: NO published rubric found.** The page, newsletter, and forum state only
that judges pick the winners. One promo post names "stellar judges from @ollama @typesafeai
@Box and @pinecone" — i.e. the connector partners judge. Inference (not a published
fact): entries that use partner connectors *meaningfully* (Pinecone memory, Box files,
Ollama/TypeSafe models) and are visibly live + useful are what partner judges reward.
The Weird Uncle Award ($1,000) explicitly rewards the *strangest* agent — a separate,
lower bar than Grand Prize.

**Demo requirements:** the form wants a demo link; the page wants a short demo in the
social post. A screen recording of the live Sprite URL + the `/connected` probe + one real
scan result is the minimum credible demo. Put the demo video in the repo under
`docs/demo/` (uncle-odds pattern).

## 10. Still unverified / open questions

1. **Antigravity subscription as unattended service brain** — see §6.2. Verification test
   defined there; default to Ollama/OpenRouter connectors.
2. **Sprite creation without a card** — official docs say $1 no-card credit exists; a
   third-party live test (25 Nov) says the `sprite` CLI refused to issue a token without a
   card. Assume a card is needed; Mas's step (see §2.2 / §11 addendum below).
3. **Pinecone index-create permission via the connector** — fix was due ~27 Nov; create
   the index in the Pinecone console first.
4. **Box `/versions` endpoint + versions on free Box plans** — fix shipped ~27 Nov;
   versions may be gated to paid Box plans (surfaces as a Box API error, not a connector
   error). Retest live; don't depend on versions for v1.
5. **No published judging rubric** — see §9. Build for "visibly live + genuinely useful +
   connectors used meaningfully", which is the only defensible reading.
6. **Sprite creation rate limits** — "10 a minute on pay-as-you-go" per a third-party
   review; not confirmed in official docs. Irrelevant for 1 Sprite.
7. **Exact gateway paths for Pinecone/Box** — copy them from the connector detail page in
   the dashboard at setup time; do not hard-code from this doc. The `GET
   /v1/gateway/list` discovery endpoint is the runtime source of truth.
8. **Form accepts late edits?** Unknown — submit once, correctly, before the deadline;
   don't count on editing after submit.
9. **Whether the $30 Sprites credit applies to an auth.md-created account** — docs say
   "New Free organizations with a card also get the $30 Sprites credit". Auth.md accounts
   start on the Free plan with $1; card step is what unlocks the rest.

## 11. Sources (all read live 28 Nov 2026, ~01:10 WIB)

- https://fly.io/hacksgiving/ (event page; submit link outlink → Google Form)
- https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform
- https://fly.io/auth.md (agentic registration spec)
- https://docs.fly.io/getting-started/agent-sign-up
- https://fly.io/changelog/agent-accounts-auth-md/ ; https://fly.io/blog/holding-the-door-for-agents/
- https://fly.io/sprites/agent-ready.md (agent brief: CLI, services, connectors, REST)
- https://docs.fly.io/sprites/concepts/services
- https://docs.fly.io/sprites/concepts/connectors (updated 2026-11-23)
- https://docs.fly.io/sprites/keeping-sprites-running (Tasks API)
- https://docs.fly.io/sprites/concepts/lifecycle
- https://docs.fly.io/about/free-plan ; https://fly.io/pricing/
- https://ollama.com/blog/fly-io-sprites (Ollama connector, 13 Oct 2026)
- https://fly.io/sprites/jev/ (TypeSafe AI / Jev connector)
- https://fly.io/changelog/another-batch-of-sprites-connectors/ (Pinecone et al.)
- https://community.fly.io/t/more-sprites-connectors-nebius-box-and-nscale/29067
- https://community.fly.io/t/box-connector-enable-file-upload-and-version-endpoints/29168
- https://community.fly.io/t/sprites-connector-urls-seem-to-be-wrong/28335 (gateway URL fix)
- https://antigravity.google/docs/install/ (agy auth: keyring, SSH flow, GEMINI_API_KEY, ADC)
- https://fly.io/sprites/ecosystem/ ; https://mcp.fly.io/ (agent ecosystem, MCP)
- https://docs.fly.io/model-context-protocol/agent-skills (fly skills, Antigravity dir)
- https://github.com/mtulp/uncle-odds (README — structure only)
- https://community.fly.io/t/hearth-a-personal-agent-on-one-sprite-wired-up-entirely-through-sprites-connectors-hacksgiving/29175
- https://github.com/alhaiqi/leakwatch (README — structure only)
- https://github.com/itsolaph/snorecenter (README — structure only)
- https://fly.io/sprites/pi/ (Pi on Sprites; model-provider sign-in pattern)
- https://www.anchorterminal.com/tools/sprites (third-party review; specs, rates, limits)


...[truncated 14078 chars]