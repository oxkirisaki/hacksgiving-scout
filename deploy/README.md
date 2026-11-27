# Deploy — Sprite service registration (NOT Docker, NOT fly deploy)

A Sprite is a persistent Linux microVM, not a container. The service is
registered with `sprite-env services` (see `docs/sprites-platform.md` §4).

## Prerequisites (human steps, once)

1. Fly.io account for `dkirisaki23@gmail.com` (auth.md flow). **No card needed to
   create a Sprite** — verified 28 Nov 2026: Sprite `scout` was created on the $1
   starter credit alone. (Free plan $5/mo + $30 Sprites credit if a card is added;
   add one if creation is ever refused or for sustained use.)
2. `sprite` CLI logged in: `curl https://sprites.dev/install.sh | bash`, then
   `sprite login`.
3. Connectors in the dashboard (Sprites → Connectors → Add connection).
   **Primary: GitHub** (OAuth consent, scopes `repo` + `read:org`) — create
   the repo on GitHub FIRST, then set `GITHUB_REPO=owner/repo` in the
   service env (there is no default; the scout never guesses your
   username — with no repo configured, issue filing is a logged no-op
   stub and scans run normally). Grant access by name prefix `scout-`.
   Copy the connector's gateway URL from its detail page into the service
   env (`GITHUB_GATEWAY_URL`).
   Optional: **Pinecone** (create the index in the Pinecone console first),
   **Box** (OAuth), **Ollama** (BYOK key). **OpenRouter managed was NOT in
   the live provider list pulled from inside the Sprite on 28 Nov 2026 —
   do not rely on it.** Copy each connector's gateway URL from its detail
   page into the service env (`PINECONE_GATEWAY_URL`, `BOX_GATEWAY_URL`,
   `OLLAMA_GATEWAY_URL`).
4. Set the trigger secret: pass `SCOUT_TRIGGER_SECRET=<random>` in the
   environment when running `deploy.sh` (it generates one if unset) — it
   is passed in `--env` at service creation, because `sprite-env` has no
   `env set` command and env only applies at creation. `POST /scan`
   requires header `X-Scout-Trigger: <secret>` when it is set.

## Deploy

```sh
./deploy/deploy.sh scout
```

What it does: creates the Sprite (if missing), makes its URL public, copies
the code onto the Sprite with `sprite file push` (no git clone, no GitHub
repo needed for the deploy itself), registers the `scout` service
(`node src/index.js`, port 8080, `SCHEDULER_ENABLED=false`), verifies.

## Wake-on-request (Pattern A)

The Sprite pauses ~30 s after going idle and billing stops. An external
trigger wakes it — the parent agent's VM cron:

```sh
# every 2 hours, from the VM cron
curl -s -X POST https://scout-<org-id>.sprites.app/scan \
  -H 'X-Scout-Trigger: <secret>'
```

`POST /scan` runs one scan synchronously and returns the summary. In
wake-on-request mode there is NO scan at service startup — the first scan
happens on the first `POST /scan` (the external cron below is what keeps
data fresh). Do NOT run a 24/7 heartbeat — that holds the Sprite awake
and billing.

## Verify

```sh
sprite exec -- sprite-env services get scout
sprite exec -- tail -n 50 /.sprite/logs/services/scout.log
curl https://scout-<org-id>.sprites.app/healthz
curl https://scout-<org-id>.sprites.app/connected
```

## Files

- `Dockerfile` — local-dev container only. The Sprite does NOT use it.
- `deploy.sh` — the deploy path above.
