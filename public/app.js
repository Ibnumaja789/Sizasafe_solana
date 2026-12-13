'use strict';
const $ = (id) => document.getElementById(id);
const decisionLog = [];
let lastAnalysis = null;
let poolsKind = 'trending';

const fmtUsd = (n) => {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const digits = abs > 0 && abs < 0.01 ? 6 : abs < 100 ? 2 : 0;
  return (n < 0 ? '-$' : '$') + abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const fmtPct = (n, digits = 2) => n == null || !Number.isFinite(n) ? '—' : `${Number(n).toFixed(digits)}%`;
const fmtNum = (n) => n == null || !Number.isFinite(n) ? '—' : Number(n).toLocaleString('en-US');
const fmtAge = (h) => h == null ? '—' : h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${h.toFixed(1)}h` : `${(h / 24).toFixed(1)}d`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path) {
  const res = await fetch(path);
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  return data;
}

async function loadHealth() {
  try {
    const h = await api('/api/health');
    $('modeBadge').textContent = `CoinGecko mode: ${h.coingeckoMode} · Data by CoinGecko API`;
  } catch { $('modeBadge').textContent = 'Data by CoinGecko API'; }
}

async function loadPools() {
  const tbody = $('poolsTable').querySelector('tbody');
  $('poolsError').hidden = true;
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Loading live pools from CoinGecko Onchain…</td></tr>';
  try {
    const data = await api(`/api/trending?kind=${poolsKind}`);
    $('poolsTitle').textContent = poolsKind === 'new' ? 'New Solana pools' : 'Trending Solana pools';
    tbody.innerHTML = data.pools.map((p) => {
      const max3 = p.reserveUsd > 0 ? 0.03 * (p.reserveUsd / 2) : null;
      const pc = p.priceChangePct.h24;
      return `<tr data-mint="${esc(p.baseMint)}" title="Click to stress-test ${esc(p.name)}">
        <td><strong>${esc(p.name)}</strong><br><span class="mono muted">${esc((p.baseMint || '').slice(0, 6))}…${esc((p.baseMint || '').slice(-4))}</span></td>
        <td>${esc(p.dex || '—')}</td>
        <td>${fmtUsd(p.reserveUsd)}</td>
        <td>${fmtUsd(p.volume24hUsd)}</td>
        <td class="${pc >= 0 ? 'pos' : 'neg'}">${pc == null ? '—' : (pc >= 0 ? '+' : '') + fmtPct(pc, 1)}</td>
        <td>${fmtNum(p.buys24h)} / ${fmtNum(p.sells24h)}</td>
        <td>${fmtAge(p.poolAgeHours)}</td>
        <td>${fmtUsd(max3)}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="8" class="muted">No pools returned.</td></tr>';
    tbody.querySelectorAll('tr[data-mint]').forEach((row) => {
      row.addEventListener('click', () => {
        $('mintInput').value = row.dataset.mint;
        $('analyzeForm').requestSubmit();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  } catch (err) {
    tbody.innerHTML = '';
    $('poolsError').textContent = err.message;
    $('poolsError').hidden = false;
  }
}

function stat(label, value, sub = '') {
  return `<div class="stat"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

function renderAnalysis(data) {
  lastAnalysis = data;
  const { pool, sizing, assessment, exitPlan, token } = data;
  $('resultSection').hidden = false;
  $('backtestResult').hidden = true;
  const title = token?.symbol ? `${token.symbol} — ${token.name || ''}` : pool.name;
  $('resultTitle').textContent = title;
  $('resultSub').innerHTML =
    `Mint <span class="mono">${esc(data.mint)}</span> · <a href="${esc(data.solscanToken)}" target="_blank" rel="noopener">Solscan token</a>` +
    ` · Deepest pool <strong>${esc(pool.name)}</strong> on ${esc(pool.dex || 'unknown DEX')}` +
    ` · <a href="${esc(pool.solscanPool)}" target="_blank" rel="noopener">Solscan pool</a>` +
    `<br>Planned size ${fmtUsd(data.sizeUsd)}${data.sizeSol ? ` (${Number(data.sizeSol).toFixed(4)} SOL)` : ''} · ${esc(data.attribution)} · ${esc(data.analyzedAt)}`;
  const badge = $('verdictBadge');
  badge.textContent = assessment.verdict;
  badge.className = `verdict ${assessment.verdict}`;
  $('scoreText').textContent = `Exit-safety score ${assessment.score}/100`;

  $('statGrid').innerHTML = [
    stat('Price', fmtUsd(pool.priceUsd)),
    stat('Pool reserve', fmtUsd(pool.reserveUsd), `Quote side ≈ ${fmtUsd(sizing.quoteReserveUsd)}`),
    stat('Volume 24h', fmtUsd(pool.volume24hUsd), `1h ${fmtUsd(pool.volume1hUsd)}`),
    stat('Buy impact', fmtPct(sizing.buyImpactPct), `at ${fmtUsd(data.sizeUsd)}`),
    stat('Sell shortfall', fmtPct(sizing.sellImpactPct), 'if you exit in one trade'),
    stat('Pool age', fmtAge(pool.poolAgeHours), pool.poolCreatedAt ? esc(pool.poolCreatedAt.slice(0, 10)) : ''),
    stat('FDV', fmtUsd(pool.fdvUsd), `Mcap ${fmtUsd(pool.marketCapUsd)}`),
    stat('Δ 24h', pool.priceChangePct.h24 == null ? '—' : fmtPct(pool.priceChangePct.h24, 1),
      `Buys/Sells ${fmtNum(pool.buys24h)}/${fmtNum(pool.sells24h)}`),
    ...(token?.holders != null ? [stat('Holders', fmtNum(token.holders),
      token.holderTop10Pct != null ? `Top 10 hold ${fmtPct(token.holderTop10Pct, 1)}` : '')] : []),
    ...(token?.gtScore != null ? [stat('GT score', Number(token.gtScore).toFixed(1),
      [token.gtVerified ? 'verified' : null,
       token.mintAuthority ? `mint auth: ${token.mintAuthority}` : null,
       token.freezeAuthority ? `freeze auth: ${token.freezeAuthority}` : null,
       token.isHoneypot && token.isHoneypot !== 'unknown' ? `honeypot: ${token.isHoneypot}` : null,
      ].filter(Boolean).join(' · '))] : []),
  ].join('');

  $('reasonsList').innerHTML = assessment.reasons.length
    ? assessment.reasons.map((r) => `<li class="${esc(r.level)}">${esc(r.text)}</li>`).join('')
    : '<li class="info">No risk flags triggered at this size. Liquidity can still disappear — re-check before signing.</li>';

  $('sizingTable').innerHTML =
    '<thead><tr><th>Impact cap</th><th>Max size</th></tr></thead><tbody>' +
    ['1', '3', '5'].map((k) => `<tr><td>${k}%</td><td>${fmtUsd(sizing.maxSizeUsd[k])}</td></tr>`).join('') +
    `<tr><td><strong>Your size</strong></td><td><strong>${fmtUsd(data.sizeUsd)}</strong> (${fmtPct(sizing.buyImpactPct)} buy / ${fmtPct(sizing.sellImpactPct)} sell)</td></tr></tbody>`;

  $('exitPlan').innerHTML = exitPlan && exitPlan.tranches
    ? `<strong>${exitPlan.tranches} tranche${exitPlan.tranches > 1 ? 's' : ''}</strong> of ~${fmtUsd(exitPlan.trancheSizeUsd)} each,
       roughly one per hour → <strong>~${exitPlan.estimatedHours}h</strong> to fully exit.<br>
       Per-tranche sell shortfall ≈ ${fmtPct(exitPlan.perTrancheSellImpactPct)}.
       Binding constraint: ${esc(exitPlan.bindingConstraint)} (cap ${fmtUsd(exitPlan.trancheCapUsd)}/tranche;
       assumptions: ≤${exitPlan.assumptions.impactCapPct}% impact and ≤${exitPlan.assumptions.volumeSharePct}% of average hourly volume).`
    : 'Could not build an exit plan from available liquidity data — treat that itself as a red flag.';

  decisionLog.push({
    analyzedAt: data.analyzedAt, mint: data.mint, symbol: token?.symbol || null,
    pool: pool.poolAddress, dex: pool.dex, sizeUsd: data.sizeUsd,
    reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd,
    buyImpactPct: sizing.buyImpactPct, sellImpactPct: sizing.sellImpactPct,
    verdict: assessment.verdict, score: assessment.score,
    reasons: assessment.reasons.map((r) => r.text).join(' | '),
  });
}

async function analyze(mint, size, unit) {
  const params = new URLSearchParams({ mint });
  if (unit === 'sol') params.set('sizeSol', size); else params.set('sizeUsd', size);
  return api(`/api/analyze?${params}`);
}

$('analyzeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const mint = $('mintInput').value.trim();
  const size = Number($('sizeInput').value);
  $('formError').hidden = true;
  if (!mint) { $('formError').textContent = 'Paste a Solana mint first — or click a trending pool below.'; $('formError').hidden = false; return; }
  if (!(size > 0)) { $('formError').textContent = 'Planned size must be greater than zero.'; $('formError').hidden = false; return; }
  $('analyzeBtn').disabled = true;
  $('analyzeBtn').textContent = 'Stress-testing…';
  try {
    renderAnalysis(await analyze(mint, size, $('unitSelect').value));
    $('resultSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    $('formError').textContent = err.message;
    $('formError').hidden = false;
  } finally {
    $('analyzeBtn').disabled = false;
    $('analyzeBtn').textContent = 'Stress-test exit';
  }
});

$('backtestBtn').addEventListener('click', async () => {
  if (!lastAnalysis) return;
  const btn = $('backtestBtn');
  btn.disabled = true; btn.textContent = 'Backtesting hourly candles…';
  try {
    const params = new URLSearchParams({ pool: lastAnalysis.pool.poolAddress, mint: lastAnalysis.mint, sizeUsd: lastAnalysis.sizeUsd });
    const data = await api(`/api/backtest?${params}`);
    const r = data.result;
    const box = $('backtestResult');
    box.hidden = false;
    if (!r.sufficient) {
      box.innerHTML = `<h3>Backtest</h3><p class="muted">${esc(r.message)} Candles available: ${r.candles}. We do not fabricate results from thin data.</p>`;
    } else {
      const row = (name, s) => `<tr><td>${name}</td><td>${fmtPct(s.medianReturnPct, 1)}</td><td>${fmtPct(s.meanReturnPct, 1)}</td><td>${fmtPct(s.winRatePct, 0)}</td><td>${fmtPct(s.worstPct, 1)}</td><td>${fmtUsd(s.meanNetUsd)}</td></tr>`;
      box.innerHTML = `<h3>Backtest — TP +50% vs staged exit</h3>
        <p class="muted">${r.candles} hourly candles (${esc(data.firstCandleAt)} → ${esc(data.lastCandleAt)}), ${r.windows} rolling entries,
        ${r.horizonHours}h horizon. Costs: ${r.assumptions.feePctPerSide}% fee + ${r.assumptions.slippagePctPerSide}% slippage per side.
        TP +50% was reached in ${fmtPct(r.tp50HitRatePct, 0)} of windows; +100% in ${fmtPct(r.tp100HitRatePct, 0)}.</p>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Strategy</th><th>Median return</th><th>Mean return</th><th>Win rate</th><th>Worst window</th><th>Mean net on ${fmtUsd(r.assumptions.sizeUsd)}</th></tr></thead>
          <tbody>${row('Sell 100% at +50%', r.strategies.tp50)}${row('Staged 40/30/30', r.strategies.staged)}</tbody>
        </table></div>
        <p class="muted">${esc(r.disclaimer)}</p>`;
    }
  } catch (err) {
    $('backtestResult').hidden = false;
    $('backtestResult').innerHTML = `<p class="error">${esc(err.message)}</p>`;
  } finally {
    btn.disabled = false; btn.textContent = 'Run hourly backtest on this pool';
  }
});

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
$('exportJsonBtn').addEventListener('click', () =>
  download('sizesafe-decision-log.json', JSON.stringify({ exportedAt: new Date().toISOString(), attribution: 'Data by CoinGecko API', entries: decisionLog }, null, 2), 'application/json'));
$('exportCsvBtn').addEventListener('click', () => {
  if (!decisionLog.length) return;
  const keys = Object.keys(decisionLog[0]);
  const csv = [keys.join(','), ...decisionLog.map((e) => keys.map((k) => `"${String(e[k] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  download('sizesafe-decision-log.csv', csv, 'text/csv');
});

$('tabTrending').addEventListener('click', () => { poolsKind = 'trending'; $('tabTrending').classList.add('active'); $('tabNew').classList.remove('active'); loadPools(); });
$('tabNew').addEventListener('click', () => { poolsKind = 'new'; $('tabNew').classList.add('active'); $('tabTrending').classList.remove('active'); loadPools(); });
$('refreshPools').addEventListener('click', loadPools);

loadHealth();
loadPools();
// Deep link: ?mint=...&sizeUsd=... auto-runs an analysis (handy for demo video).
const q = new URLSearchParams(location.search);
if (q.get('mint')) {
  $('mintInput').value = q.get('mint');
  if (q.get('sizeUsd')) $('sizeInput').value = q.get('sizeUsd');
  $('analyzeForm').requestSubmit();
}
