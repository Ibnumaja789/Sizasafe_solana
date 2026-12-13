# SizeSafe Solana

**Exit-liquidity stress test & position sizing for long-tail Solana tokens.**

> Everyone asks “is it safe to buy?” SizeSafe asks: **can you actually get out?**

![SizeSafe Solana home](docs/screenshots/01-home-trending.png)

Rug-checkers tell you whether a token looks like a scam. They do not tell you
whether *your* position size fits through the exit. On long-tail Solana pools,
a $500 buy into an $18k-reserve pool can cost several percent on entry — and
more on the way out, exactly when everyone else is selling too. SizeSafe
quantifies that before you sign anything.

**Data by CoinGecko API** (CoinGecko Onchain / GeckoTerminal, Solana mainnet).

## Features

- **Trending & new Solana pools** (live from CoinGecko Onchain), each row showing
  reserve, 24h volume, price change, buys/sells, pool age, and the maximum
  position size that keeps impact ≤ 3%. Click a pool to analyze it.
- **Exit stress test** for any Solana mint + planned size (USD or SOL):
  deepest pool, reserve, volume, pool age, price change, buys/sells, FDV/market
  cap, token info, and Solscan links for mint and pool.
- **Transparent impact model** (formulas below, shown in the UI): estimated
  buy impact, sell shortfall, and maximum size for 1% / 3% / 5% impact.
- **PASS / CAUTION / FAIL verdict** with a 0–100 exit-safety score and a
  human-readable reason for every deduction.
- **Staged exit plan**: tranche count/size and estimated hours to exit while
  respecting both an impact cap and a share of average hourly volume.
- **Hourly backtest** on the selected pool: “sell 100% at +50%” vs a staged
  40/30/30 exit (+50% / +100% / horizon), rolling entries, explicit fee and
  slippage assumptions. If there are fewer than 48 hourly candles, it says so
  instead of fabricating a result.
- **Decision log export** (JSON/CSV) of every analysis in the session.
- **Read-only by design**: no wallet connection, no signing, no trade
  execution, no custody. Solana addresses are validated as base58.

![Analysis verdict](docs/screenshots/02-analysis-verdict.png)
![Backtest](docs/screenshots/03-backtest.png)

## Quick start

Requires Node.js ≥ 18. **Zero external dependencies** — nothing to install.

```bash
git clone <this-repo>
cd sizesafe-solana
npm start          # http://localhost:3000
npm test           # unit tests (synthetic fixtures, no network)
```

Open <http://localhost:3000>, click a trending pool or paste a mint such as
BONK (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`), enter a planned size,
and hit **Stress-test exit**.

Deep links work too: `/?mint=<MINT>&sizeUsd=500` auto-runs an analysis
(handy for demos).

### Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `COINGECKO_MODE` | `keyless` | `keyless` \| `demo` \| `pro` (`analyst` = alias of `pro`) |
| `COINGECKO_API_KEY` | — | Required for `demo`/`pro`. Server-side env only; never sent to the browser, logged, or committed. |
| `PORT` | `3000` | HTTP port |
| `CACHE_TTL_MS` | `60000` | Upstream response cache TTL |

## How the CoinGecko API is used

CoinGecko Onchain is the core data source for every number in the app.
Three modes are supported so judges can run it with no key, and production
can use a paid plan:

| Mode | Base URL | Auth |
|---|---|---|
| `keyless` (default) | `https://api.geckoterminal.com/api/v2` | none (public GeckoTerminal API) |
| `demo` | `https://api.coingecko.com/api/v3/onchain` | `x-cg-demo-api-key` header |
| `pro` / Analyst | `https://pro-api.coingecko.com/api/v3/onchain` | `x-cg-pro-api-key` header |

Endpoints used (network is always `solana`):

| Endpoint | Used for |
|---|---|
| `GET /networks/solana/trending_pools` | Trending pools table |
| `GET /networks/solana/new_pools` | New pools table |
| `GET /networks/solana/tokens/{mint}/pools` | Find the deepest pool for a mint; SOL/USD conversion via wrapped SOL pools |
| `GET /networks/solana/tokens/{mint}/info` | Token name/symbol, CoinGecko coin id, links, description |
| `GET /networks/solana/pools/{pool}` | Pool details + price orientation for the backtest |
| `GET /networks/solana/pools/{pool}/ohlcv/hour` | Hourly candles for the exit-rule backtest |

Attribution **“Data by CoinGecko API”** is shown in the UI header/footer, in
every API response, and in exported decision logs. Upstream responses are
cached briefly (60s default); rate limits return an honest error (with one
backoff retry and stale-cache fallback) instead of fake data.

## How Solana is used

- Every pool, mint and price is **Solana mainnet** onchain data (PumpSwap,
  Orca, Raydium, Meteora and other Solana DEXes as indexed by CoinGecko).
- Mint/pool addresses are validated as Solana base58 public keys.
- Results link out to **Solscan** for the token mint and the pool account so
  users can verify onchain state themselves.
- The tool is intentionally **read-only**: it never connects a wallet, asks
  for a signature, or executes a swap. Sizing advice is computed offchain
  from public pool state.

## The math (assumptions shown in the UI)

A pool with total reserve `R` (USD, both sides) is approximated as a
constant-product pool split 50/50, so quote reserve `Q = R / 2`:

- **Buy impact** = `size / Q` (average execution price vs spot)
- **Sell shortfall** = `size / (Q + size)` (proceeds vs spot value)
- **Max size for impact `t`** = `t × Q` (the buy side binds)

Verdict deductions consider reserve depth, impact at the planned size,
position as a share of 24h volume, pool age, buy/sell flow balance, 24h
price move, and FDV vs market cap. Every deduction is listed with its reason.

**Staged exit**: tranche size is capped by both a 3% impact limit and 10% of
average hourly volume; one tranche per hour gives the estimated exit time.

**Backtest**: hourly OHLCV, rolling entries every 6h, 72h horizon.
Strategy A sells 100% when a candle high reaches +50% (else at horizon end);
Strategy B sells 40% at +50%, 30% at +100%, 30% at horizon end. Default
costs are 0.5% fee + 1% slippage per side, displayed with the results.

### Limitations

- Concentrated-liquidity pools (Orca Whirlpools, Raydium CLMM, Meteora DLMM)
  can be deeper than the 50/50 model near the active range and far shallower
  outside it. Output is a stress estimate, **not a quote**.
- Reserve/volume are snapshots; long-tail liquidity can be pulled between
  analysis and execution. Re-check the live aggregator quote before signing.
- Hourly candles hide intra-hour wicks, liquidity removal and failed
  transactions. Past price action does not predict future returns.
- Holder/security fields depend on what the data source returns for a token;
  missing fields are shown as unavailable, never invented.
- This is an analytics tool, not financial advice.

## What was built during the hackathon (from 1 Dec 2026)

SizeSafe Solana was designed and built from scratch during the hackathon
window (core build: 14 Dec 2026):

- The entire app in this repo: Node.js server (zero dependencies), vanilla
  JS/CSS frontend, CoinGecko Onchain client with keyless/demo/pro modes,
  caching and rate-limit handling.
- The exit-liquidity sizing model, verdict engine, staged exit planner and
  hourly backtester (`src/risk.js`), with unit tests (`test/`).
- Trending/new pool discovery, decision-log export, Solscan linking, docs
  and demo materials.

Prior work disclosure: the *concept* — gating trades on exit liquidity and
fees paid, not just entry momentum — was inspired by the author's pre-existing
personal Solana trading research/system (built before 1 Dec). No code, data,
logs, wallet addresses or credentials from that system are included in this
repo; everything here is a clean, standalone implementation against the
public CoinGecko Onchain API.

## Project structure

```
server.js            HTTP server + JSON API (/api/health, /api/trending, /api/analyze, /api/backtest)
src/coingecko.js     CoinGecko Onchain client (keyless/demo/pro, cache, errors)
src/normalize.js     Pool/token response normalization + price orientation
src/risk.js          Pure sizing / verdict / staged-exit / backtest math
src/validate.js      Solana base58 address validation
public/              Vanilla HTML/CSS/JS frontend (no build step)
test/                node:test unit tests (synthetic fixtures, labeled)
docs/                Submission draft, demo video script, screenshots
```

## License

MIT — see [LICENSE](LICENSE).

**Data by CoinGecko API.**
