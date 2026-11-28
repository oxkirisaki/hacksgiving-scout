#!/usr/bin/env bash
# Deploy the scout to a Fly.io Sprite (run where the `sprite` CLI is logged in).
# Pattern from docs/sprites-platform.md §0/§4 — sprite-env services, NOT fly deploy,
# NOT Docker. Requires: Sprite created + connectors granted (dashboard).
# Code is copied with `sprite file push` (no GitHub repo needed).
set -euo pipefail

SPRITE="${1:-scout}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
SECRET="${SCOUT_TRIGGER_SECRET:-$(openssl rand -hex 16 2>/dev/null || head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')}"
echo "Trigger secret (save it — POST /scan needs header X-Scout-Trigger: <secret>): $SECRET"

echo "== 1. Sprite: $SPRITE (create if missing) =="
sprite create --skip-console "$SPRITE" 2>/dev/null || echo "(Sprite already exists)"
sprite use "$SPRITE"
sprite config update --url-auth public

echo "== 2. Code onto the Sprite (file push, no git needed) =="
# Push code ONLY — never the whole repo: data/state.json, data/runs/,
# data/reports/ and data/memory.jsonl are LIVE runtime state on the Sprite.
# A whole-repo push clobbers them with the stale local copies (28 Nov 07:5x:
# state.json reverted to lastRunId 193031 while newer runs existed).
for d in src test deploy docs demo scripts data/baseline; do
  sprite file push -s "$SPRITE" -r -p "$REPO_DIR/$d/" "/home/sprite/scout/$d/"
done
for f in README.md package.json Dockerfile .env.example .gitignore data/highlights.json; do
  sprite file push -s "$SPRITE" -p "$REPO_DIR/$f" "/home/sprite/scout/$f"
done
sprite exec --no-stdin -s "$SPRITE" -- node --version

echo "== 3. Register the service (wake-on-request: no in-process scheduler) =="
# No `services update` exists — env only applies at creation, so delete first.
sprite exec --no-stdin -s "$SPRITE" -- sprite-env services delete scout 2>/dev/null || true
sprite exec --no-stdin -s "$SPRITE" -- sprite-env services create scout \
  --cmd node \
  --args "src/index.js" \
  --dir /home/sprite/scout \
  --env "PORT=8080,SCHEDULER_ENABLED=false,SCOUT_CONNECTOR=ollama,SCAN_INTERVAL_MINUTES=360,SPRITES_GATEWAY_URL=https://api.sprites.dev,SCOUT_TRIGGER_SECRET=$SECRET,GITHUB_GATEWAY_URL=${GITHUB_GATEWAY_URL:-},GITHUB_REPO=${GITHUB_REPO:-},OLLAMA_GATEWAY_URL=${OLLAMA_GATEWAY_URL:-},OLLAMA_MODEL=${OLLAMA_MODEL:-},BRAIN_CHAT_PATH=${BRAIN_CHAT_PATH:-/chat/completions},PINECONE_GATEWAY_URL=${PINECONE_GATEWAY_URL:-},PINECONE_INDEX=${PINECONE_INDEX:-},BOX_GATEWAY_URL=${BOX_GATEWAY_URL:-},BOX_FOLDER_ID=${BOX_FOLDER_ID:-}" \
  --http-port 8080

echo "== 4. Verify =="
sleep 3
sprite exec --no-stdin -s "$SPRITE" -- sprite-env services get scout
sprite exec --no-stdin -s "$SPRITE" -- tail -n 30 /.sprite/logs/services/scout.log
sprite info
echo "Dashboard: $(sprite info 2>/dev/null | grep -o 'https://[^ ]*sprites.app' | head -1)/"
echo "Trigger a scan: curl -X POST <url>/scan -H 'X-Scout-Trigger: <secret>'"
