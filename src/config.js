// Central config. Everything is env-overridable; nothing secret is hardcoded.
//
// Connector model (per docs/sprites-platform.md §5): the gateway base is
// https://api.sprites.dev (SPRITES_GATEWAY_URL); each connector's full gateway
// URL (incl. connection id) comes from its detail page — copy, don't construct.
// Locally, with no gateway configured, connectors run in stub mode (logged,
// never crashing, never needing a credential).
export const config = {
  port: Number(process.env.PORT || 8080),
  scanIntervalMinutes: Number(process.env.SCAN_INTERVAL_MINUTES || 360),
  // On a Sprite the in-process interval is OFF by default (Pattern A:
  // wake-on-request — an external trigger hits POST /scan; the Sprite sleeps
  // between scans and billing stops). Locally it stays on.
  schedulerEnabled: process.env.SCHEDULER_ENABLED !== 'false',
  // Shared secret for POST /scan (set on the Sprite; unset = no check locally).
  triggerSecret: process.env.SCOUT_TRIGGER_SECRET || '',
  ethRpcUrl: process.env.ETH_RPC_URL || 'https://eth.drpc.org',
  ethRpcFallbacks: [
    'https://eth-mainnet.public.blastapi.io',
    'https://ethereum.publicnode.com',
  ],
  // Sprites gateway.
  gatewayUrl: process.env.SPRITES_GATEWAY_URL || '',
  pineconeGatewayUrl: process.env.PINECONE_GATEWAY_URL || '',
  pineconeIndex: process.env.PINECONE_INDEX || '',
  boxGatewayUrl: process.env.BOX_GATEWAY_URL || '',
  boxFolderId: process.env.BOX_FOLDER_ID || '',
  ollamaGatewayUrl: process.env.OLLAMA_GATEWAY_URL || '',
  ollamaModel: process.env.OLLAMA_MODEL || 'glm-5.3',
  // Chat path on the brain gateway. Built-in Ollama connector: '/v1/chat/completions'.
  // Custom API connector (e.g. Groq, base https://api.groq.com/openai/v1):
  // '/chat/completions' — the base already ends in /v1.
  brainChatPath: process.env.BRAIN_CHAT_PATH || '/v1/chat/completions',
  openrouterGatewayUrl: process.env.OPENROUTER_GATEWAY_URL || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'openai/gpt-oss-120b:free',
  // GitHub issues (one per passing candidate). The repo is NEVER defaulted:
  // GITHUB_REPO (owner/repo) must be set after the repo is created on
  // GitHub. Empty means "no repo configured" — fileIssue becomes a logged
  // no-op stub and the scan runs normally.
  githubGatewayUrl: process.env.GITHUB_GATEWAY_URL || '',
  githubRepo: process.env.GITHUB_REPO || '',
  // Model selection (uncle-odds pattern): SCOUT_CONNECTOR=ollama|openrouter.
  connector: process.env.SCOUT_CONNECTOR || 'ollama',
  dailyCalls: Number(process.env.SCOUT_DAILY_CALLS || 80),
  dataDir: new URL('../data/', import.meta.url).pathname,
  userAgent:
    'hacksgiving-scout/0.1.0 (+https://github.com/oxkirisaki/hacksgiving-scout)',
};
