// Minimal eth_call client (no deps, no keccak — selectors are precomputed constants).
// Used for the Lido Lend market-activation watch: read-only calls only, never a tx.
import { config } from './config.js';

const LIDO_CORE = '0x026a770badc7126c7252Ef8d407E5b9C56147491';
const LIDO_MARKET_ID =
  '0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29';

// Selectors verified with `cast sig` on 28 Nov 2026:
//   marketController(bytes32)    -> 0x961496be
//   isSettlementEnabled(bytes32) -> 0xd7bb876e
//   market(bytes32)              -> 0x5c60e39a
const SELECTORS = {
  marketController: '0x961496be',
  isSettlementEnabled: '0xd7bb876e',
  market: '0x5c60e39a',
};

function encodeCall(selector, bytes32Arg) {
  return selector + bytes32Arg.slice(2).padStart(64, '0');
}

function decodeAddress(hex) {
  return '0x' + hex.slice(-40);
}

function decodeBool(hex) {
  return BigInt(hex) !== 0n;
}

async function ethCall(rpcUrl, to, data) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [{ to, data }, 'latest'],
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status} at ${rpcUrl}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC error at ${rpcUrl}: ${JSON.stringify(j.error)}`);
  return j.result;
}

export async function readLidoMarket() {
  const rpcs = [config.ethRpcUrl, ...config.ethRpcFallbacks];
  let lastError = null;
  for (const rpc of rpcs) {
    try {
      const [controllerRaw, settlementRaw, marketRaw] = await Promise.all([
        ethCall(rpc, LIDO_CORE, encodeCall(SELECTORS.marketController, LIDO_MARKET_ID)),
        ethCall(rpc, LIDO_CORE, encodeCall(SELECTORS.isSettlementEnabled, LIDO_MARKET_ID)),
        ethCall(rpc, LIDO_CORE, encodeCall(SELECTORS.market, LIDO_MARKET_ID)),
      ]);
      const controller = decodeAddress(controllerRaw);
      const settlementEnabled = decodeBool(settlementRaw);
      const marketNonZero = BigInt(marketRaw) !== 0n;
      const activated = controller !== '0x0000000000000000000000000000000000000000' || settlementEnabled;
      return {
        ok: true,
        rpc,
        marketId: LIDO_MARKET_ID,
        core: LIDO_CORE,
        controller,
        settlementEnabled,
        marketNonZero,
        activated,
        // TVL cannot be read until the market exists (no vault yet); activation itself is the trigger.
        tvlUsd: null,
      };
    } catch (e) {
      lastError = e;
    }
  }
  return { ok: false, error: String(lastError?.message || lastError) };
}
