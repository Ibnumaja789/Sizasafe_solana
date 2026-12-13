'use strict';
/**
 * SizeSafe Solana — pure sizing / risk / backtest math.
 *
 * Model (transparent, deliberately conservative):
 * A pool with total reserve R (USD, both sides) is approximated as a
 * constant-product pool split 50/50, so the quote-side reserve is Q = R / 2.
 *   Buy S USD of the token : average execution price rises by S / Q
 *                            -> buyImpact = S / Q
 *   Sell tokens worth S USD at spot : proceeds are Q * S / (Q + S)
 *                            -> sellImpact (shortfall) = S / (Q + S)
 * Concentrated-liquidity pools (Orca Whirlpools, Raydium CLMM, Meteora DLMM)
 * can be deeper than this near the active range and shallower outside it.
 * Treat the output as a stress estimate, not a quote. Always re-check the
 * live quote in your aggregator before signing anything.
 */

function num(v, fallback = null) {
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? n : fallback;
}

function quoteReserveUsd(reserveUsd) {
  const r = num(reserveUsd, 0);
  return r > 0 ? r / 2 : 0;
}

function buyImpactPct(sizeUsd, reserveUsd) {
  const q = quoteReserveUsd(reserveUsd);
  if (q <= 0 || !(sizeUsd > 0)) return null;
  return (sizeUsd / q) * 100;
}

function sellImpactPct(sizeUsd, reserveUsd) {
  const q = quoteReserveUsd(reserveUsd);
  if (q <= 0 || !(sizeUsd > 0)) return null;
  return (sizeUsd / (q + sizeUsd)) * 100;
}

/** Largest size whose buy AND sell impact both stay <= targetPct. Buy binds. */
function maxSizeForImpactPct(targetPct, reserveUsd) {
  const q = quoteReserveUsd(reserveUsd);
  if (q <= 0 || !(targetPct > 0)) return null;
  return (targetPct / 100) * q;
}

function sizingTable(sizeUsd, reserveUsd) {
  return {
    sizeUsd,
    reserveUsd: num(reserveUsd, 0),
    quoteReserveUsd: quoteReserveUsd(reserveUsd),
    buyImpactPct: buyImpactPct(sizeUsd, reserveUsd),
    sellImpactPct: sellImpactPct(sizeUsd, reserveUsd),
    roundTripImpactPct:
      buyImpactPct(sizeUsd, reserveUsd) == null
        ? null
        : buyImpactPct(sizeUsd, reserveUsd) + sellImpactPct(sizeUsd, reserveUsd),
    maxSizeUsd: {
      '1': maxSizeForImpactPct(1, reserveUsd),
      '3': maxSizeForImpactPct(3, reserveUsd),
      '5': maxSizeForImpactPct(5, reserveUsd),
    },
  };
}

/**
 * Staged exit plan: split the position into tranches that each respect a
 * per-tranche sell-impact cap and a share of average hourly volume.
 */
function stagedExitPlan({ sizeUsd, reserveUsd, volume24hUsd, impactCapPct = 3, volumeSharePct = 10 }) {
  if (!(sizeUsd > 0)) return null;
  const byImpact = maxSizeForImpactPct(impactCapPct, reserveUsd);
  const hourlyVolume = num(volume24hUsd, 0) > 0 ? num(volume24hUsd) / 24 : null;
  const byVolume = hourlyVolume ? (volumeSharePct / 100) * hourlyVolume : null;
  const caps = [byImpact, byVolume].filter((v) => v != null && v > 0);
  const trancheCap = caps.length ? Math.min(...caps) : null;
  if (!trancheCap) {
    return { trancheCapUsd: null, tranches: null, estimatedHours: null, bindingConstraint: 'unknown-liquidity' };
  }
  const tranches = Math.max(1, Math.ceil(sizeUsd / trancheCap));
  const trancheSize = sizeUsd / tranches;
  return {
    trancheCapUsd: trancheCap,
    trancheSizeUsd: trancheSize,
    tranches,
    // One tranche per hour keeps each hour's selling within the volume share.
    estimatedHours: tranches,
    perTrancheSellImpactPct: sellImpactPct(trancheSize, reserveUsd),
    bindingConstraint: byVolume != null && byVolume <= (byImpact ?? Infinity) ? 'hourly-volume' : 'price-impact',
    assumptions: { impactCapPct, volumeSharePct, hourlyVolumeUsd: hourlyVolume },
  };
}

/**
 * Verdict + score from pool facts and the planned size.
 * Every deduction is returned as a human-readable reason.
 */
function assessRisk({ sizeUsd, reserveUsd, volume24hUsd, poolAgeHours, buys24h, sells24h, priceChange24hPct, fdvUsd, marketCapUsd }) {
  const reasons = [];
  let score = 100;
  const deduct = (points, level, text) => { score -= points; reasons.push({ level, points, text }); };

  const reserve = num(reserveUsd, 0);
  const volume = num(volume24hUsd, 0);
  const impact = buyImpactPct(sizeUsd, reserve);

  if (reserve <= 0) deduct(100, 'fail', 'No measurable pool reserve — exit liquidity cannot be verified.');
  else if (reserve < 2000) deduct(60, 'fail', `Pool reserve is only $${fmt(reserve)} — a position this size may not be exitable at all.`);
  else if (reserve < 10000) deduct(35, 'caution', `Thin pool reserve ($${fmt(reserve)}). Small sells can move the price hard.`);
  else if (reserve < 50000) deduct(18, 'caution', `Modest pool reserve ($${fmt(reserve)}). Long-tail liquidity can vanish quickly.`);
  else if (reserve < 250000) deduct(6, 'info', `Pool reserve $${fmt(reserve)} is workable but still long-tail.`);

  if (impact == null) deduct(40, 'fail', 'Price impact could not be estimated from available data.');
  else if (impact > 10) deduct(55, 'fail', `Planned size implies ~${impact.toFixed(1)}% buy impact (and a similar exit cost). Size is far too large for this pool.`);
  else if (impact > 5) deduct(32, 'caution', `Planned size implies ~${impact.toFixed(1)}% buy impact. Consider cutting size to the 3% row or below.`);
  else if (impact > 3) deduct(18, 'caution', `Planned size implies ~${impact.toFixed(1)}% buy impact — above the 3% comfort line.`);
  else if (impact > 1) deduct(6, 'info', `Planned size implies ~${impact.toFixed(2)}% buy impact.`);

  if (volume > 0 && sizeUsd > 0) {
    const ratio = sizeUsd / volume;
    if (ratio > 0.5) deduct(35, 'fail', `Position is ${(ratio * 100).toFixed(0)}% of 24h volume — exiting would dominate the market.`);
    else if (ratio > 0.1) deduct(20, 'caution', `Position is ${(ratio * 100).toFixed(1)}% of 24h volume. Exit will take time and move price.`);
    else if (ratio > 0.02) deduct(8, 'info', `Position is ${(ratio * 100).toFixed(1)}% of 24h volume.`);
  } else if (volume <= 0) {
    deduct(25, 'caution', 'No 24h volume reported — there may be no buyers when you want to sell.');
  }

  if (reserve > 0 && volume > 0 && reserve / volume > 100) {
    deduct(30, 'caution', `Reserve is ${(reserve / volume).toFixed(0)}x 24h volume — reported reserve may be concentrated/out-of-range liquidity that is not actually available to trade against. Sizing may be optimistic.`);
  }

  const age = num(poolAgeHours, null);
  if (age != null) {
    if (age < 1) deduct(30, 'caution', `Pool is under 1 hour old (${age.toFixed(2)}h). Reserves and holder base are unproven.`);
    else if (age < 24) deduct(15, 'caution', `Pool is ${age.toFixed(1)}h old — less than a day of trading history.`);
    else if (age < 24 * 7) deduct(5, 'info', `Pool age is ${(age / 24).toFixed(1)} days.`);
  }

  const buys = num(buys24h, null); const sells = num(sells24h, null);
  if (buys != null && sells != null && buys + sells > 0) {
    const sellShare = sells / (buys + sells);
    if (sellShare > 0.65) deduct(12, 'caution', `Sell transactions dominate the last 24h (${(sellShare * 100).toFixed(0)}% sells).`);
    else if (sellShare > 0.55) deduct(5, 'info', `Slightly sell-heavy flow in the last 24h (${(sellShare * 100).toFixed(0)}% sells).`);
  }

  const pc = num(priceChange24hPct, null);
  if (pc != null) {
    if (pc < -50) deduct(18, 'caution', `Price is down ${Math.abs(pc).toFixed(0)}% in 24h — momentum and liquidity may still be draining.`);
    else if (pc > 300) deduct(12, 'caution', `Price is up ${pc.toFixed(0)}% in 24h — entering after a vertical move raises exit risk.`);
  }

  const fdv = num(fdvUsd, null); const mcap = num(marketCapUsd, null);
  if (fdv != null && mcap != null && mcap > 0 && fdv / mcap > 5) {
    deduct(10, 'caution', `FDV is ${(fdv / mcap).toFixed(1)}x market cap — large locked/undistributed supply can dilute or dump later.`);
  }
  if (mcap == null && fdv != null) {
    reasons.push({ level: 'info', points: 0, text: 'Market cap not reported by the data source; FDV is shown instead. Treat valuation as unverified.' });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const hasFail = reasons.some((r) => r.level === 'fail');
  const verdict = hasFail || score < 40 ? 'FAIL' : score < 75 ? 'CAUTION' : 'PASS';
  return { verdict, score, reasons };
}

function fmt(n) {
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/**
 * Backtest two exit rules on hourly OHLCV candles.
 * candles: [{t (sec), o,h,l,c, v}] ascending, price in USD.
 * Rules (entry at each rolling start close, horizon capped):
 *  A "tp50"   : sell 100% when a candle high reaches +50%, else at horizon end.
 *  B "staged" : sell 40% at +50%, 30% at +100%, remaining 30% at horizon end.
 * Costs: feePct per side + slippagePct per side, applied to proceeds.
 * This is a mechanical simulation on past data, not a prediction.
 */
function backtest({ candles, sizeUsd = 100, feePct = 0.5, slippagePct = 1, horizonHours = 72, stepHours = 6 }) {
  const clean = (candles || []).filter((c) => c && num(c.c, 0) > 0 && num(c.h, 0) > 0);
  if (clean.length < 48) {
    return { sufficient: false, candles: clean.length, needed: 48, message: 'Not enough hourly candles for a meaningful backtest (need at least 48).' };
  }
  const cost = (feePct + slippagePct) / 100;
  const runWindow = (startIdx) => {
    const entry = clean[startIdx].c;
    const endIdx = Math.min(clean.length - 1, startIdx + horizonHours);
    const window = clean.slice(startIdx + 1, endIdx + 1);
    const endPrice = clean[endIdx].c;
    const hit = (mult) => window.some((c) => c.h >= entry * mult);
    // A
    const aExit = hit(1.5) ? entry * 1.5 : endPrice;
    const aReturn = (aExit / entry) * (1 - cost) / (1 + cost) - 1;
    // B
    let bProceedsMult = 0;
    bProceedsMult += 0.4 * (hit(1.5) ? 1.5 : endPrice / entry);
    bProceedsMult += 0.3 * (hit(2.0) ? 2.0 : endPrice / entry);
    bProceedsMult += 0.3 * (endPrice / entry);
    const bReturn = bProceedsMult * (1 - cost) / (1 + cost) - 1;
    return { aReturn, bReturn, hitTp50: hit(1.5), hitTp100: hit(2.0) };
  };
  const runs = [];
  for (let i = 0; i + 24 < clean.length; i += stepHours) runs.push(runWindow(i));
  const summarize = (key) => {
    const vals = runs.map((r) => r[key]).sort((a, b) => a - b);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const median = vals[Math.floor(vals.length / 2)];
    const winRate = vals.filter((v) => v > 0).length / vals.length;
    return {
      meanReturnPct: mean * 100,
      medianReturnPct: median * 100,
      winRatePct: winRate * 100,
      bestPct: vals[vals.length - 1] * 100,
      worstPct: vals[0] * 100,
      meanNetUsd: sizeUsd * mean,
    };
  };
  return {
    sufficient: true,
    candles: clean.length,
    windows: runs.length,
    horizonHours,
    stepHours,
    assumptions: { sizeUsd, feePctPerSide: feePct, slippagePctPerSide: slippagePct, entry: 'candle close', tpFill: 'target price when candle high reaches it' },
    tp50HitRatePct: (runs.filter((r) => r.hitTp50).length / runs.length) * 100,
    tp100HitRatePct: (runs.filter((r) => r.hitTp100).length / runs.length) * 100,
    strategies: { tp50: summarize('aReturn'), staged: summarize('bReturn') },
    disclaimer: 'Past price action does not predict future returns. Hourly candles hide intra-hour wicks, liquidity removal and failed transactions.',
  };
}

module.exports = { num, quoteReserveUsd, buyImpactPct, sellImpactPct, maxSizeForImpactPct, sizingTable, stagedExitPlan, assessRisk, backtest };
