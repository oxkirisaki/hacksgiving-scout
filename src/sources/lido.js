// Lido Lend market-activation watch (on-chain, read-only eth_call).
// Market activates only when the Lend Operational Committee's activation motion
// is enacted. Activation = marketController(mid) != 0 OR isSettlementEnabled.
// Wraps src/eth.js with scout semantics.
import { readLidoMarket } from '../eth.js';

export async function fetchLido() {
  const r = await readLidoMarket();
  return { source: 'lido-lend-watch', fetchedAt: new Date().toISOString(), ...r };
}
