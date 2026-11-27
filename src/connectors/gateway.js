// Sprites gateway client — shape verified by the platform research track
// (docs/sprites-platform.md §5).
//
//   Gateway: https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>
//   - NO Authorization header: the gateway identifies the calling Sprite from
//     Fly.io's request signature and attaches the stored credential itself.
//   - Calls only work from INSIDE a running Sprite (401 from elsewhere).
//   - The exact gateway URL for each connector comes from its detail page;
//     pass the full URL via env (PINECONE_GATEWAY_URL, BOX_GATEWAY_URL, ...).
//   - Discovery: GET https://api.sprites.dev/v1/gateway/list (runtime truth).
//
// Locally (no gateway URL configured) every call is STUBBED: it logs the call
// to data/connector-log.jsonl and returns a stub result. The service never
// crashes and never needs a credential to run locally.
import { config } from '../config.js';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const logPath = join(config.dataDir, 'connector-log.jsonl');

export const mode = config.gatewayUrl ? 'gateway' : 'stub';

export async function logCall(connector, op, payload, result) {  try {
    await mkdir(config.dataDir, { recursive: true });
    await appendFile(
      logPath,
      JSON.stringify({ ts: new Date().toISOString(), mode, connector, op, payload, result }) + '\n',
    );
  } catch { /* logging must never break a scan */ }
}

// Call a provider through its gateway URL. `gatewayBase` is the full URL from
// the connector detail page, e.g.
//   https://api.sprites.dev/v1/gateway/ollama/<connection_id>
// `path` is appended (e.g. `/v1/chat/completions`).
// logCall is exported so connectors with their own stub paths (e.g. GitHub
// with no repo configured) can log the same way instead of staying silent.
export async function gatewayCall(connector, gatewayBase, path, { method = 'POST', body = null, headers = {} } = {}) {
  if (!gatewayBase) {
    const result = { stubbed: true, connector, op: path, note: 'no gateway URL configured — local stub' };
    await logCall(connector, path, body, result);
    return result;
  }
  const url = gatewayBase.replace(/\/$/, '') + path;
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === null ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`gateway ${connector}${path} HTTP ${res.status}`);
  const text = await res.text();
  let result;
  try { result = JSON.parse(text); } catch { result = { raw: text }; }
  await logCall(connector, path, body, { ok: true });
  return result;
}

// Runtime discovery of connected providers. Works only inside a Sprite;
// locally it returns the stub note (and the caller must not treat that as a failure).
export async function discoverConnectors() {
  if (!config.gatewayUrl) {
    return { stubbed: true, note: 'no SPRITES_GATEWAY_URL — run inside a Sprite to discover connectors' };
  }
  const res = await fetch(`${config.gatewayUrl.replace(/\/$/, '')}/v1/gateway/list`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`gateway list HTTP ${res.status}`);
  return res.json();
}
