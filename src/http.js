// Tiny fetch helper: timeout + UA + one retry on transient 5xx/network errors.
import { config } from './config.js';

export async function fetchText(url, { timeoutMs = 30000, headers = {} } = {}) {
  const attempt = async () => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': config.userAgent, Accept: '*/*', ...headers },
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } finally {
      clearTimeout(t);
    }
  };
  try {
    return await attempt();
  } catch (e) {
    // One retry for transient failures (5xx / abort / reset).
    if (/HTTP 5|abort|ECONNRESET|ETIMEDOUT|fetch failed/i.test(String(e?.message || e))) {
      await new Promise((r) => setTimeout(r, 2000));
      return await attempt();
    }
    throw e;
  }
}

export async function fetchJson(url, opts) {
  return JSON.parse(await fetchText(url, opts));
}
