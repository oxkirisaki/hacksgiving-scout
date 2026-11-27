// Mas's intake filter — the scout only passes a candidate onward if ALL hold,
// verified live that run. A scout can never prove a bug; it only says
// "this program is worth a Day-1". Prior is LOW/MEDIUM/HIGH, never a finding.
//
// Rules (Mas, 25–27 Nov 2026):
//  1. Fee verified live ≤ $5: $0 always OK; $1–$5 only if a valid High/Critical
//     is plausible (flagged, Day-1 decides); > $5 fails.
//  2. NOT Mantis (cooldown after the 25 Nov submit; mass-submit on a new
//     account gets ALL reports rejected).
//  3. EVM smart contracts in scope (not web-only, not Solana/NEAR/Cairo/Rust-only).
//  4. Clear payment (crypto preferred; fiat-only / locked-vesting flagged).
//  5. No reputation gate blocking a fresh account (or flagged explicitly).
//  6. Severity bar by program age: < 90 days since launch -> Medium floor;
//     older -> High–Critical floor, non-obvious methods only.

export const FEE_CAP_USD = 5;
export const NEW_PROGRAM_DAYS = 90;
export const ENDING_SOON_DAYS = 7;

const NON_EVM_HINTS = [
  'solana', 'near', 'cairo', 'starknet', 'sui', 'move', 'aptos',
  'cosmos', 'substrate', 'polkadot', 'bitcoin', 'zcash', 'kvm', 'linux',
];
const EVM_HINTS = [
  'solidity', 'evm', 'ethereum', 'smart contract', 'erc20', 'erc4626',
  'vyper', 'foundry', 'hardhat',
];
const WEB_ONLY_HINTS = ['website', 'web app', 'mobile app', 'android', 'ios'];

function daysSince(dateStr) {
  if (!dateStr) return null;
  const d = (Date.now() - new Date(dateStr).getTime()) / 86400000;
  return Number.isFinite(d) ? d : null;
}

export function ageBar(program) {
  const age = daysSince(program.launchDate);
  if (age === null) return { bar: 'unknown', ageDays: null, note: 'launch date unknown — treat as long-running (High–Critical bar)' };
  if (age < NEW_PROGRAM_DAYS) return { bar: 'medium', ageDays: Math.round(age), note: `new program (${Math.round(age)}d) — Medium floor` };
  return { bar: 'high-critical', ageDays: Math.round(age), note: `long-running (${Math.round(age)}d) — High–Critical floor, non-obvious only` };
}

export function feeVerdict(program) {
  const fee = program.feeUsd;
  if (fee === null || fee === undefined) {
    return { pass: false, verdict: 'fee-unverified', reason: 'fee not verifiable from this source — re-check on the program page before Day-1' };
  }
  if (fee === 0) return { pass: true, verdict: 'free', reason: 'fee $0 verified live' };
  if (fee <= FEE_CAP_USD) {
    return { pass: true, verdict: 'fee-1-5', reason: `fee $${fee} — OK only for a valid High/Critical (Mas rule)` };
  }
  return { pass: false, verdict: 'fee-over-cap', reason: `fee $${fee} > $5 cap` };
}

export function stackVerdict(program) {
  const text = `${program.tagsText || ''} ${program.name || ''}`.toLowerCase();
  if (program.platform === 'mantis') {
    return { pass: false, verdict: 'mantis', reason: 'Mantis — cooldown, do not pick' };
  }
  if (NON_EVM_HINTS.some((h) => text.includes(h)) && !EVM_HINTS.some((h) => text.includes(h))) {
    return { pass: false, verdict: 'non-evm', reason: 'non-EVM stack' };
  }
  if (WEB_ONLY_HINTS.some((h) => text.includes(h)) && !EVM_HINTS.some((h) => text.includes(h))) {
    return { pass: false, verdict: 'web-only', reason: 'web/app-only scope, no smart contracts' };
  }
  if (EVM_HINTS.some((h) => text.includes(h))) {
    return { pass: true, verdict: 'evm', reason: 'EVM smart-contract signals present' };
  }
  // No stack signal in the directory record: do NOT reject, flag for Day-1 to verify.
  return { pass: true, verdict: 'stack-unverified', reason: 'no stack signal in directory record — verify scope on program page' };
}

export function repGateFlag(program) {
  // Known gates live in program metadata when present; otherwise unknown.
  const raw = program.raw || {};
  const gate = raw.minReputation ?? raw.reputationGate ?? null;
  if (gate && Number(gate) > 0) {
    return { gated: true, gate: Number(gate), note: `reputation gate ${gate} — blocks fresh accounts` };
  }
  return { gated: false, gate: null, note: '' };
}

export function paymentFlag(program) {
  const currency = (program.currency || '').toUpperCase();
  const notes = [];
  if (!currency) notes.push('payout currency unknown');
  if (/VESt|LOCK/i.test(currency + (program.tagsText || ''))) notes.push('locked/vesting payout suspected');
  return { currency: currency || 'unknown', flags: notes };
}

// Full intake decision for one program.
export function filterProgram(program) {
  const fee = feeVerdict(program);
  const stack = stackVerdict(program);
  const bar = ageBar(program);
  const gate = repGateFlag(program);
  const pay = paymentFlag(program);
  const reasons = [];
  if (!fee.pass) reasons.push(fee.reason);
  if (!stack.pass) reasons.push(stack.reason);
  if (program.status && program.status !== 'live') reasons.push(`status ${program.status}`);
  if (gate.gated) reasons.push(gate.note);
  const pass = reasons.length === 0;
  // Prior: new programs get MEDIUM (worth a Day-1 sooner); old ones LOW
  // (they need a High–Critical, non-obvious angle — the scout cannot judge that).
  const prior = pass ? (bar.bar === 'medium' ? 'MEDIUM' : 'LOW') : null;
  return {
    pass,
    prior,
    reasons,
    checks: { fee, stack, bar, gate, pay },
  };
}

export function isEndingSoon(program, now = new Date()) {
  if (!program.endDate) return false;
  const days = (new Date(program.endDate).getTime() - now.getTime()) / 86400000;
  return days >= 0 && days <= ENDING_SOON_DAYS;
}
