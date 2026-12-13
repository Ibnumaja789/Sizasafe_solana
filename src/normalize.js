'use strict';
const { num } = require('./risk');

function mintFromRelId(id) {
  if (!id) return null;
  const idx = id.indexOf('_');
  return idx >= 0 ? id.slice(idx + 1) : id;
}

/** Normalize one CoinGecko Onchain pool object. `focusMint` decides price orientation. */
function normalizePool(pool, focusMint = null) {
  const a = pool.attributes || {};
  const rel = pool.relationships || {};
  const baseMint = mintFromRelId(rel.base_token?.data?.id);
  const quoteMint = mintFromRelId(rel.quote_token?.data?.id);
  const focusIsQuote = focusMint != null && focusMint === quoteMint;
  const tx24 = a.transactions?.h24 || {};
  const createdAt = a.pool_created_at || null;
  return {
    poolAddress: a.address,
    name: a.name,
    dex: rel.dex?.data?.id || null,
    baseMint,
    quoteMint,
    focusIsQuote,
    priceUsd: num(focusIsQuote ? a.quote_token_price_usd : a.base_token_price_usd),
    reserveUsd: num(a.reserve_in_usd, 0),
    volume24hUsd: num(a.volume_usd?.h24, 0),
    volume1hUsd: num(a.volume_usd?.h1, 0),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    priceChangePct: {
      m5: num(a.price_change_percentage?.m5),
      h1: num(a.price_change_percentage?.h1),
      h6: num(a.price_change_percentage?.h6),
      h24: num(a.price_change_percentage?.h24),
    },
    buys24h: num(tx24.buys),
    sells24h: num(tx24.sells),
    buyers24h: num(tx24.buyers),
    sellers24h: num(tx24.sellers),
    poolCreatedAt: createdAt,
    poolAgeHours: createdAt ? Math.max(0, (Date.now() - Date.parse(createdAt)) / 3_600_000) : null,
    solscanPool: a.address ? `https://solscan.io/account/${a.address}` : null,
  };
}

function normalizeTokenInfo(payload) {
  const a = payload?.data?.attributes || {};
  return {
    address: a.address || null,
    name: a.name || null,
    symbol: a.symbol || null,
    decimals: a.decimals ?? null,
    coingeckoCoinId: a.coingecko_coin_id || null,
    imageUrl: a.image_url || null,
    websites: Array.isArray(a.websites) ? a.websites : [],
    twitterHandle: a.twitter_handle || null,
    telegramHandle: a.telegram_handle || null,
    description: a.description ? String(a.description).slice(0, 600) : null,
    // Holder / security fields are only present on some plans/tokens.
    holders: a.holders?.count ?? a.holders ?? null,
    holderTop10Pct: a.holders?.distribution_percentage?.top_10 ?? null,
    gtScore: a.gt_score ?? null,
    gtVerified: a.gt_verified ?? null,
    mintAuthority: a.mint_authority ?? null,
    freezeAuthority: a.freeze_authority ?? null,
    isHoneypot: a.is_honeypot ?? null,
    solscanToken: a.address ? `https://solscan.io/token/${a.address}` : null,
  };
}

module.exports = { mintFromRelId, normalizePool, normalizeTokenInfo };
