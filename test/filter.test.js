// Unit tests (node --test). No network: parser + filter logic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterProgram, feeVerdict, ageBar, isEndingSoon } from '../src/filter.js';

// --- fee rule (Mas, 25 Nov 2026): $0 always OK, $1–$5 only for valid High/Critical, >$5 fails.
test('feeVerdict: $0 passes', () => {
  assert.equal(feeVerdict({ feeUsd: 0 }).pass, true);
  assert.equal(feeVerdict({ feeUsd: 0 }).verdict, 'free');
});
test('feeVerdict: $5 passes with the High/Critical condition', () => {
  const v = feeVerdict({ feeUsd: 5 });
  assert.equal(v.pass, true);
  assert.equal(v.verdict, 'fee-1-5');
});
test('feeVerdict: $7 and $25 fail', () => {
  assert.equal(feeVerdict({ feeUsd: 7 }).pass, false);
  assert.equal(feeVerdict({ feeUsd: 25 }).pass, false);
});
test('feeVerdict: unverified fee fails closed', () => {
  assert.equal(feeVerdict({ feeUsd: null }).pass, false);
  assert.equal(feeVerdict({}).pass, false);
});

// --- age bar (Mas, 27 Nov 2026): <90d -> Medium floor, else High–Critical.
test('ageBar: new program gets Medium floor', () => {
  const tenDaysAgo = new Date(Date.now() - 10 * 86400000).toISOString();
  assert.equal(ageBar({ launchDate: tenDaysAgo }).bar, 'medium');
});
test('ageBar: 3-year program gets High–Critical floor', () => {
  assert.equal(ageBar({ launchDate: '2023-12-15T09:00:00.000Z' }).bar, 'high-critical');
});
test('ageBar: unknown launch date fails closed to High–Critical', () => {
  assert.equal(ageBar({ launchDate: null }).bar, 'unknown');
});

// --- ending-soon window: 7 days.
test('isEndingSoon: inside 7d true, past/outside false', () => {
  const in3 = new Date(Date.now() + 3 * 86400000).toISOString();
  const in10 = new Date(Date.now() + 10 * 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  assert.equal(isEndingSoon({ endDate: in3 }), true);
  assert.equal(isEndingSoon({ endDate: in10 }), false);
  assert.equal(isEndingSoon({ endDate: past }), false);
  assert.equal(isEndingSoon({ endDate: null }), false);
});

// --- full filter: a new free EVM program passes; an old paid one does not.
test('filterProgram: new + free + EVM passes with MEDIUM prior', () => {
  const p = {
    platform: 'immunefi',
    slug: 'lido-lend',
    name: 'Lido Lend',
    launchDate: '2026-11-27T13:30:00.000Z',
    feeUsd: 0,
    status: 'live',
    tagsText: 'Solidity ETH Smart Contract Lending',
  };
  const f = filterProgram(p);
  assert.equal(f.pass, true);
  assert.equal(f.prior, 'MEDIUM');
});
test('filterProgram: fee $25 fails even when new', () => {
  const p = {
    platform: 'immunefi',
    slug: 'usdt0',
    name: 'USDT0',
    launchDate: '2026-11-27T13:30:00.000Z',
    feeUsd: 25,
    status: 'live',
    tagsText: 'Solidity ETH Smart Contract',
  };
  const f = filterProgram(p);
  assert.equal(f.pass, false);
  assert.match(f.reasons.join(' '), /25/);
});
test('filterProgram: non-EVM stack fails', () => {
  const p = {
    platform: 'hackenproof',
    slug: 'kvmctf',
    name: 'kvmCTF',
    launchDate: '2026-11-11T00:00:00.000Z',
    feeUsd: 0,
    status: 'live',
    tagsText: 'Linux KVM hypervisor',
  };
  assert.equal(filterProgram(p).pass, false);
});
test('filterProgram: paused program fails', () => {
  const p = {
    platform: 'immunefi',
    slug: 'balancer',
    name: 'Balancer',
    launchDate: '2022-01-01T00:00:00.000Z',
    feeUsd: 0,
    status: 'paused',
    tagsText: 'Solidity',
  };
  assert.equal(filterProgram(p).pass, false);
});
