'use strict';
// Unit tests use synthetic fixtures only — no network, no live market data.
const test = require('node:test');
const assert = require('node:assert/strict');
const risk = require('../src/risk');

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('buy impact: size / (reserve/2)', () => {
  // reserve $20k -> quote reserve $10k; $100 buy -> 1%
  assert.ok(close(risk.buyImpactPct(100, 20000), 1));
  assert.ok(close(risk.buyImpactPct(1000, 20000), 10));
});

test('sell shortfall: size / (quoteReserve + size)', () => {
  assert.ok(close(risk.sellImpactPct(100, 20000), (100 / 10100) * 100));
  assert.ok(risk.sellImpactPct(1000, 20000) < risk.buyImpactPct(1000, 20000));
});

test('max size for impact caps', () => {
  assert.ok(close(risk.maxSizeForImpactPct(1, 20000), 100));
  assert.ok(close(risk.maxSizeForImpactPct(3, 20000), 300));
  assert.ok(close(risk.maxSizeForImpactPct(5, 20000), 500));
  assert.equal(risk.maxSizeForImpactPct(3, 0), null);
});

test('impact is null without reserve or size', () => {
  assert.equal(risk.buyImpactPct(100, 0), null);
  assert.equal(risk.buyImpactPct(0, 20000), null);
  assert.equal(risk.sellImpactPct(-5, 20000), null);
});

test('staged exit respects the tighter of impact and volume caps', () => {
  // reserve $200k -> 3% impact cap = $3,000; volume $240k/day -> hourly $10k, 10% = $1,000 binds
  const plan = risk.stagedExitPlan({ sizeUsd: 5000, reserveUsd: 200000, volume24hUsd: 240000 });
  assert.equal(plan.bindingConstraint, 'hourly-volume');
  assert.equal(plan.tranches, 5);
  assert.ok(close(plan.trancheSizeUsd, 1000));
  assert.ok(plan.perTrancheSellImpactPct < 3);
});

test('staged exit single tranche for small size in deep pool', () => {
  const plan = risk.stagedExitPlan({ sizeUsd: 50, reserveUsd: 1000000, volume24hUsd: 5000000 });
  assert.equal(plan.tranches, 1);
});

test('verdict FAIL when size dwarfs the pool', () => {
  const r = risk.assessRisk({ sizeUsd: 5000, reserveUsd: 8000, volume24hUsd: 20000, poolAgeHours: 100, buys24h: 100, sells24h: 90, priceChange24hPct: 5, fdvUsd: 100000, marketCapUsd: 90000 });
  assert.equal(r.verdict, 'FAIL');
  assert.ok(r.reasons.some((x) => x.level === 'fail'));
});

test('verdict PASS for modest size in deep, older pool', () => {
  const r = risk.assessRisk({ sizeUsd: 100, reserveUsd: 2000000, volume24hUsd: 5000000, poolAgeHours: 24 * 90, buys24h: 5000, sells24h: 4800, priceChange24hPct: 4, fdvUsd: 100000000, marketCapUsd: 95000000 });
  assert.equal(r.verdict, 'PASS');
  assert.ok(r.score >= 75);
});

test('verdict CAUTION for thin new pool', () => {
  const r = risk.assessRisk({ sizeUsd: 100, reserveUsd: 30000, volume24hUsd: 80000, poolAgeHours: 3, buys24h: 300, sells24h: 200, priceChange24hPct: 80, fdvUsd: 500000, marketCapUsd: 400000 });
  assert.equal(r.verdict, 'CAUTION');
});

test('backtest refuses thin data instead of fabricating', () => {
  const candles = Array.from({ length: 10 }, (_, i) => ({ t: i * 3600, o: 1, h: 1.1, l: 0.9, c: 1, v: 100 }));
  const r = risk.backtest({ candles });
  assert.equal(r.sufficient, false);
});

test('backtest TP+50 beats holding flat, staged in between (synthetic fixture)', () => {
  // Price rises 1 -> 2 linearly over 100 hours, then flat.
  const candles = Array.from({ length: 160 }, (_, i) => {
    const p = i < 100 ? 1 + i / 100 : 2;
    return { t: i * 3600, o: p, h: p * 1.01, l: p * 0.99, c: p, v: 1000 };
  });
  const r = risk.backtest({ candles, sizeUsd: 100, feePct: 0, slippagePct: 0 });
  assert.equal(r.sufficient, true);
  assert.ok(r.tp50HitRatePct > 0);
  assert.ok(r.strategies.tp50.medianReturnPct > 0);
  assert.ok(r.strategies.staged.medianReturnPct >= r.strategies.tp50.medianReturnPct - 50);
});

test('backtest costs reduce returns', () => {
  const candles = Array.from({ length: 160 }, (_, i) => {
    const p = i < 100 ? 1 + i / 100 : 2;
    return { t: i * 3600, o: p, h: p * 1.01, l: p * 0.99, c: p, v: 1000 };
  });
  const free = risk.backtest({ candles, feePct: 0, slippagePct: 0 });
  const costly = risk.backtest({ candles, feePct: 2, slippagePct: 3 });
  assert.ok(costly.strategies.tp50.meanReturnPct < free.strategies.tp50.meanReturnPct);
});

test('inflated reserve vs volume is flagged (CLMM spoof guard)', () => {
  const r = risk.assessRisk({ sizeUsd: 100, reserveUsd: 100000000, volume24hUsd: 10000, poolAgeHours: 24 * 30, buys24h: 100, sells24h: 90, priceChange24hPct: 1, fdvUsd: 1000000, marketCapUsd: 900000 });
  assert.ok(r.reasons.some((x) => /concentrated\/out-of-range/.test(x.text)));
  assert.notEqual(r.verdict, 'PASS');
});
