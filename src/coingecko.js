'use strict';
/**
 * CoinGecko Onchain client — three modes, key only from server env.
 *
 *  keyless (default): https://api.geckoterminal.com/api/v2
 *                     Public GeckoTerminal API (CoinGecko's onchain product).
 *                     No key needed, so judges can run the app immediately.
 *  demo:              https://api.coingecko.com/api/v3/onchain
 *                     Header x-cg-demo-api-key: $COINGECKO_API_KEY
 *  pro:               https://pro-api.coingecko.com/api/v3/onchain
 *                     Header x-cg-pro-api-key: $COINGECKO_API_KEY
 *                     (Analyst plan keys use the pro host/header.)
 *
 * The API key is read from process.env on the server only. It is never sent
 * to the browser, never logged, and never written to disk by this app.
 */

const MODES = {
  keyless: { base: 'https://api.geckoterminal.com/api/v2', header: null },
  demo: { base: 'https://api.coingecko.com/api/v3/onchain', header: 'x-cg-demo-api-key' },
  pro: { base: 'https://pro-api.coingecko.com/api/v3/onchain', header: 'x-cg-pro-api-key' },
};

function resolveMode(env = process.env) {
  const raw = String(env.COINGECKO_MODE || 'keyless').toLowerCase();
  if (raw === 'analyst') return 'pro';
  return MODES[raw] ? raw : 'keyless';
}

class UpstreamError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const cache = new Map();
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 60_000);

async function fetchJson(path, { env = process.env, fetchImpl = fetch } = {}) {
  const mode = resolveMode(env);
  const { base, header } = MODES[mode];
  const url = `${base}${path}`;
  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const headers = { accept: 'application/json' };
  if (header) {
    const key = env.COINGECKO_API_KEY;
    if (!key) {
      throw new UpstreamError(500, `COINGECKO_MODE=${mode} requires COINGECKO_API_KEY in the server environment. Use COINGECKO_MODE=keyless to run without a key.`);
    }
    headers[header] = key;
  }

  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15_000) });
    } catch (err) {
      throw new UpstreamError(502, `Could not reach CoinGecko Onchain (${mode} mode): ${err.message}`);
    }
    if (res.status !== 429 || attempt === 1) break;
    // Keyless public tier is rate-limited; one short backoff retry.
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (res.status === 429) {
    if (cached) return cached.data; // serve stale rather than fail the page
    throw new UpstreamError(429, 'CoinGecko Onchain rate limit hit. Wait a few seconds and retry, or use a demo/pro API key for higher limits.');
  }
  if (res.status === 404) {
    throw new UpstreamError(404, 'Not found on CoinGecko Onchain. Check the mint/pool address and that it trades on Solana.');
  }
  if (!res.ok) {
    throw new UpstreamError(502, `CoinGecko Onchain returned HTTP ${res.status} (${mode} mode).`);
  }
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}

// --- Endpoint wrappers (network is always solana) ---
const trendingPools = (opts) => fetchJson('/networks/solana/trending_pools?page=1', opts);
const newPools = (opts) => fetchJson('/networks/solana/new_pools?page=1', opts);
const tokenPools = (mint, opts) => fetchJson(`/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`, opts);
const tokenInfo = (mint, opts) => fetchJson(`/networks/solana/tokens/${encodeURIComponent(mint)}/info`, opts);
const poolDetails = (pool, opts) => fetchJson(`/networks/solana/pools/${encodeURIComponent(pool)}`, opts);
const poolOhlcvHour = (pool, limit = 168, opts) =>
  fetchJson(`/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/hour?aggregate=1&limit=${limit}&currency=usd`, opts);

module.exports = { MODES, resolveMode, UpstreamError, fetchJson, trendingPools, newPools, tokenPools, tokenInfo, poolDetails, poolOhlcvHour, _cache: cache };
