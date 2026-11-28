// Ollama — primary runtime brain (per platform research §6.2).
// Antigravity's subscription is UNVERIFIED as an unattended headless brain
// (interactive browser OAuth + keyring; may not survive cold boots), so the
// service does NOT depend on it. Antigravity stays dev-time: the coding agent
// used on the Sprite to build/test/deploy this service.
//
// Ollama connector: OpenAI-compatible chat completions through the gateway,
// no Authorization header (gateway attaches the stored key).
//   POST <gateway>/v1/chat/completions  { model, messages, max_tokens }
// Named cloud models (built-in Ollama connector): glm-5.3, kimi-k3,
// deepseek-v4.1-flash. Live brain is Groq via Custom API connector:
// model openai/gpt-oss-120b (llama-3.3-70b-versatile is retired on Groq).
// Stub mode: rule-based summary, explicitly labelled — the scan still
// produces honest output without a model.
import { gatewayCall, mode } from './gateway.js';
import { config } from '../config.js';

export async function ollamaChat(text, { maxTokens = 400 } = {}) {
  if (mode === 'gateway' && config.ollamaGatewayUrl) {
    return gatewayCall('ollama', config.ollamaGatewayUrl, config.brainChatPath, {
      body: {
        model: config.ollamaModel,
        messages: [{ role: 'user', content: text }],
        max_tokens: maxTokens,
      },
    });
  }
  const lines = text.split('\n').filter(Boolean).slice(0, 6).join('\n');
  return {
    stubbed: true,
    model: 'none (local stub — rule-based extract)',
    summary: lines,
  };
}
