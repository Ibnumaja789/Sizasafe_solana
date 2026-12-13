'use strict';
/**
 * SizeSafe Solana server — zero external dependencies.
 * Run: npm start   (or: node server.js)   Port: $PORT (default 3000)
 * Read-only: no wallet connection, no signing, no trade execution.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const cg = require('./src/coingecko');
const { normalizePool, normalizeTokenInfo } = require('./src/normalize');
const risk = require('./src/risk');
const { isSolanaAddress } = require('./src/validate');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const WSOL_MINT = 'So11111111111111111111111111111111111111112';
const ATTRIBUTION = 'Data by CoinGecko API';

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function parsePositive(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

async function solPriceUsd() {
  const payload = await cg.tokenPools(WSOL_MINT);
  const pools = (payload.data || []).map((p) => normalizePool(p, WSOL_MINT));
  pools.sort((a, b) => b.reserveUsd - a.reserveUsd);
  return pools[0]?.priceUsd || null;
}

async function handleTrending(res, url) {
  const kind = url.searchParams.get('kind') === 'new' ? 'new' : 'trending';
  const payload = kind === 'new' ? await cg.newPools() : await cg.trendingPools();
  const pools = (payload.data || []).map((p) => normalizePool(p));
  sendJson(res, 200, { ok: true, kind, mode: cg.resolveMode(), attribution: ATTRIBUTION, pools });
}

async function handleAnalyze(res, url) {
  const mint = (url.searchParams.get('mint') || '').trim();
  if (!isSolanaAddress(mint)) {
    return sendJson(res, 400, { ok: false, error: 'Enter a valid Solana mint address (base58, 32-44 characters).' });
  }
  let sizeUsd = parsePositive(url.searchParams.get('sizeUsd'));
  const sizeSol = parsePositive(url.searchParams.get('sizeSol'));
  let solUsd = null;
  if (sizeUsd == null && sizeSol != null) {
    solUsd = await solPriceUsd();
    if (!solUsd) return sendJson(res, 502, { ok: false, error: 'Could not fetch SOL/USD price to convert your SOL size. Enter the size in USD instead.' });
    sizeUsd = sizeSol * solUsd;
  }
  if (sizeUsd == null) sizeUsd = 100;

  const [poolsPayload, infoPayload] = await Promise.all([
    cg.tokenPools(mint),
    cg.tokenInfo(mint).catch(() => null), // info is enrichment; pools are essential
  ]);
  const allPools = (poolsPayload.data || [])
    .map((p) => normalizePool(p, mint))
    .filter((p) => p.baseMint === mint || p.quoteMint === mint)
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
  // FDV/market-cap fields describe the pool's BASE token, so prefer pools
  // where the focus mint is the base; fall back to quote-side pools only
  // when no base-side pool exists.
  const basePools = allPools.filter((p) => p.baseMint === mint);
  const pools = basePools.length ? basePools : allPools;
  if (!pools.length) {
    return sendJson(res, 404, { ok: false, error: 'No Solana pools found for this mint on CoinGecko Onchain. It may be unlisted, brand new, or not a tradable token mint.' });
  }
  const pool = pools[0];
  const sizing = risk.sizingTable(sizeUsd, pool.reserveUsd);
  const assessment = risk.assessRisk({
    sizeUsd,
    reserveUsd: pool.reserveUsd,
    volume24hUsd: pool.volume24hUsd,
    poolAgeHours: pool.poolAgeHours,
    buys24h: pool.buys24h,
    sells24h: pool.sells24h,
    priceChange24hPct: pool.priceChangePct.h24,
    fdvUsd: pool.fdvUsd,
    marketCapUsd: pool.marketCapUsd,
  });
  const exitPlan = risk.stagedExitPlan({ sizeUsd, reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd });
  sendJson(res, 200, {
    ok: true,
    mode: cg.resolveMode(),
    attribution: ATTRIBUTION,
    analyzedAt: new Date().toISOString(),
    mint,
    solscanToken: `https://solscan.io/token/${mint}`,
    sizeUsd,
    sizeSol: sizeSol ?? (solUsd ? sizeUsd / solUsd : null),
    solPriceUsd: solUsd,
    token: infoPayload ? normalizeTokenInfo(infoPayload) : null,
    pool,
    otherPools: pools.slice(1, 6).map((p) => ({ poolAddress: p.poolAddress, name: p.name, dex: p.dex, reserveUsd: p.reserveUsd, volume24hUsd: p.volume24hUsd })),
    sizing,
    assessment,
    exitPlan,
    model: 'Constant-product approximation: quote reserve = reserve/2. Buy impact = size/quoteReserve; sell shortfall = size/(quoteReserve+size). Concentrated-liquidity pools can differ — treat as a stress estimate, not a quote.',
  });
}

async function handleBacktest(res, url) {
  const pool = (url.searchParams.get('pool') || '').trim();
  const mint = (url.searchParams.get('mint') || '').trim();
  if (!isSolanaAddress(pool)) return sendJson(res, 400, { ok: false, error: 'Enter a valid Solana pool address.' });
  const sizeUsd = parsePositive(url.searchParams.get('sizeUsd'), 100);
  const feePct = Math.min(5, Math.max(0, Number(url.searchParams.get('feePct') ?? 0.5) || 0));
  const slippagePct = Math.min(20, Math.max(0, Number(url.searchParams.get('slippagePct') ?? 1) || 0));

  const [details, ohlcv] = await Promise.all([cg.poolDetails(pool), cg.poolOhlcvHour(pool, 168)]);
  const normalized = normalizePool(details.data, mint || null);
  const invert = Boolean(mint && normalized.focusIsQuote);
  const list = ohlcv?.data?.attributes?.ohlcv_list || [];
  let candles = list
    .map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))
    .sort((a, b) => a.t - b.t);
  if (invert) {
    candles = candles.map((k) => ({ t: k.t, o: 1 / k.o, h: 1 / k.l, l: 1 / k.h, c: 1 / k.c, v: k.v }));
  }
  const result = risk.backtest({ candles, sizeUsd, feePct, slippagePct });
  sendJson(res, 200, {
    ok: true,
    mode: cg.resolveMode(),
    attribution: ATTRIBUTION,
    pool: normalized,
    priceOrientation: invert ? 'inverted (focus mint is the quote token)' : 'base token price in USD',
    firstCandleAt: candles.length ? new Date(candles[0].t * 1000).toISOString() : null,
    lastCandleAt: candles.length ? new Date(candles[candles.length - 1].t * 1000).toISOString() : null,
    result,
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, app: 'SizeSafe Solana', network: 'solana', coingeckoMode: cg.resolveMode(), attribution: ATTRIBUTION, readOnly: true });
    }
    if (url.pathname === '/api/trending') return await handleTrending(res, url);
    if (url.pathname === '/api/analyze') return await handleAnalyze(res, url);
    if (url.pathname === '/api/backtest') return await handleBacktest(res, url);
    if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { ok: false, error: 'Unknown API route.' });

    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const filePath = path.join(PUBLIC_DIR, rel);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    const status = err instanceof cg.UpstreamError ? err.status : 500;
    sendJson(res, status, { ok: false, error: err.message || 'Unexpected server error.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`SizeSafe Solana running at http://localhost:${PORT} (CoinGecko mode: ${cg.resolveMode()})`);
    console.log(ATTRIBUTION);
  });
}

module.exports = server;
module.exports.server = server;
