# Superteam Earn submission draft — SizeSafe Solana

Copy-paste draft for the Superteam x CoinGecko Long Tail hackathon form.
Deadline: **15 Dec 2026, 23:59 UTC** (16 Dec 06:59 WIB).
Track: **Trading & Financial Markets**.

## Project name

SizeSafe Solana

## One-line pitch

Exit-liquidity stress test and position sizing for long-tail Solana tokens:
paste a mint and a planned size, and see whether you can actually get out —
buy/sell impact, max size for 1%/3%/5% impact, a staged exit plan, and a
PASS/CAUTION/FAIL verdict, powered by CoinGecko Onchain data.

## Description (long)

Rug-checkers answer “is this token a scam?” They do not answer “does my
position fit through the exit?” On long-tail Solana pools, reserve depth —
not the entry signal — is what determines whether a trade survives. A $500
buy into an $18k-reserve pool already costs ~5% in impact, and exiting into
falling liquidity costs more.

SizeSafe Solana makes exit liquidity the first-class metric:

- Live trending and new Solana pools from CoinGecko Onchain, each with
  reserve, volume, age, buy/sell flow and max size at 3% impact. Click to
  analyze.
- For any mint + planned size (USD or SOL): deepest pool, transparent
  constant-product impact model (buy impact, sell shortfall, max size for
  1%/3%/5%), PASS/CAUTION/FAIL verdict with a reason for every deduction,
  and a staged exit plan (tranches, estimated hours, binding constraint).
- Hourly OHLCV backtest comparing “sell 100% at +50%” vs a staged
  40/30/30 exit, with explicit fee/slippage assumptions — and an honest
  “not enough data” state for thin pools instead of fabricated numbers.
- Decision-log export (JSON/CSV) so traders can audit their sizing calls.
- Read-only: no wallet connection, no signing, no trade execution.

Built during the hackathon as a zero-dependency Node.js app (judges can run
it with `npm start`, no install, no API key required in keyless mode).

## Role of the CoinGecko API

CoinGecko Onchain is the core data layer — every pool, price, reserve,
volume and candle in the app comes from it:

- `GET /networks/solana/trending_pools` and `/new_pools` — pool discovery
- `GET /networks/solana/tokens/{mint}/pools` — deepest-pool selection and
  SOL/USD conversion
- `GET /networks/solana/tokens/{mint}/info` — token identity and links
- `GET /networks/solana/pools/{pool}` — pool details / price orientation
- `GET /networks/solana/pools/{pool}/ohlcv/hour` — backtest candles

Three modes are supported: keyless public GeckoTerminal (default, so judges
need no key), CoinGecko demo (`x-cg-demo-api-key`), and pro/Analyst
(`x-cg-pro-api-key`), with the key read only from server environment.
“Data by CoinGecko API” attribution is visible in the UI, API responses and
exports. Responses are cached briefly; rate limits surface as honest errors
with backoff/stale fallback rather than fake data.

## How Solana is used

All data is Solana mainnet onchain pool state across Solana DEXes
(PumpSwap, Orca, Raydium, Meteora, …) as indexed by CoinGecko. Mint and pool
addresses are validated as Solana base58 keys, and every result links to
Solscan for independent onchain verification. The app is deliberately
read-only — sizing is computed offchain from public pool state, with no
wallet connection or transaction signing.

## Demo description

Live demo: https://sizasafe-solana.vercel.app
Repo: https://github.com/Ibnumaja789/Sizasafe_solana
Video (≤3 min): https://x.com/mazaibnu/status/2132220347907035450

Demo flow: open the app → trending Solana pools load live → click a
long-tail pool (or paste a mint) → enter a planned size → verdict, impact
table and staged exit plan appear → run the hourly backtest → export the
decision log. Local run: `npm start`, then http://localhost:3000
(`npm test` runs the unit tests).

## What was built from 1 Dec onwards

The complete SizeSafe app in this repo was designed and built during the
hackathon (core build 14 Dec 2026): server, frontend, CoinGecko client,
sizing/verdict/backtest engine, tests, docs and demo materials. The concept
of gating on exit liquidity was inspired by the author's earlier personal
Solana trading research; no prior code, data, logs or credentials are
included.

## Submission checklist

- [ ] Superteam Earn account created (human entrant) and listing opened
- [x] Public GitHub repo pushed (README, `.env.example`; screenshots not yet uploaded — optional)
- [x] Live demo deployed and URL pasted above (keyless mode, verified 14 Dec 2026 ~04:05 WIB: `/api/health` ok)
- [x] Demo video ≤ 3 minutes recorded and uploaded to X (@mazaibnu)
- [ ] Track selected: Trading & Financial Markets
- [ ] CoinGecko attribution visible in app + README (done in repo)
- [ ] No API keys/secrets in repo or video (check `.env` is not committed)
- [ ] Submit before 15 Dec 2026 23:59 UTC; screenshot the confirmation

## Prize note (internal)

USDC prizes are for 1st–3rd only ($3,000 / $2,000 / $1,250 in this track);
4th–5th receive API plans. The complimentary Analyst key claim closed
12 Dec — this project runs keyless/demo instead.
