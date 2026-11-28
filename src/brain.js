// Model router: picks the brain by SCOUT_CONNECTOR and enforces the daily
// model-call budget (uncle-odds pattern: SCOUT_DAILY_CALLS, default 80).
// Ollama is primary; OpenRouter managed (:free models) is the fallback.
// The budget is tracked in data/state.json (callsToday + day) so a cold boot
// does not reset it.
import { config } from './config.js';
import { ollamaChat } from './connectors/ollama.js';
import { openrouterChat } from './connectors/openrouter.js';
import { loadState, saveState } from './store.js';

function today() {
  return new Date().toISOString().slice(0, 10);
}

export async function summarize(text, { maxTokens = 400 } = {}) {
  const state = await loadState();
  const day = today();
  if (state.modelDay !== day) {
    state.modelDay = day;
    state.modelCalls = 0;
  }
  if ((state.modelCalls || 0) >= config.dailyCalls) {
    return { skipped: true, reason: `daily model budget reached (${config.dailyCalls})`, summary: null };
  }
  const fn = config.connector === 'openrouter' ? openrouterChat : ollamaChat;
  const result = await fn(text, { maxTokens });
  state.modelCalls = (state.modelCalls || 0) + 1;
  await saveState(state);
  // Normalize: every caller reads `.summary` (dashboard, GitHub issues).
  // The gateway returns a raw chat completion; the stub already returns
  // `summary`. Without this, a real model verdict never renders anywhere.
  const summaryText = result?.summary || result?.choices?.[0]?.message?.content?.trim() || null;
  return { connector: config.connector, model: config.connector === 'openrouter' ? config.openrouterModel : config.ollamaModel, ...result, summary: summaryText };
}
