// OpenRouter managed connector — model fallback #2 (per platform research §5.6).
// One-click enable in the dashboard, no signup needed; `:free` models cost $0.
// Same OpenAI-compatible shape as Ollama; selected with SCOUT_CONNECTOR=openrouter.
import { gatewayCall, mode } from './gateway.js';
import { config } from '../config.js';

export async function openrouterChat(text, { maxTokens = 400 } = {}) {
  if (mode === 'gateway' && config.openrouterGatewayUrl) {
    return gatewayCall('openrouter', config.openrouterGatewayUrl, '/v1/chat/completions', {
      body: {
        model: config.openrouterModel,
        messages: [{ role: 'user', content: text }],
        max_tokens: maxTokens,
      },
    });
  }
  return { stubbed: true, model: 'none (local stub)', summary: text.split('\n').filter(Boolean).slice(0, 6).join('\n') };
}
