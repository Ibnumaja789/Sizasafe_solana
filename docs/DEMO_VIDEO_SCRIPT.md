# Demo video script — SizeSafe Solana (≤ 3 minutes)

Target runtime: **2:30–2:50**. Record at 1080p, browser zoom ~110%, dark UI
fills the frame. Use the deployed demo (or localhost) in keyless mode.
Pre-load the page once so trending pools are cached and fast. Have a mint
ready to paste: BONK `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, plus one
thin trending pool picked from the table on recording day.

| Time | Shot | Narration |
|---|---|---|
| 0:00–0:15 | Hero section, cursor on headline | “Every rug-checker asks: is it safe to buy? Nobody asks the question that actually loses you money on long-tail Solana tokens — can you get out? This is SizeSafe Solana.” |
| 0:15–0:35 | Scroll to trending pools table; hover rows | “These are live trending Solana pools from CoinGecko Onchain. Reserve, volume, age, buy/sell flow — and the column that matters: the maximum position size that keeps your price impact under three percent.” |
| 0:35–0:55 | Click a thin trending pool; result loads | “Click any pool. SizeSafe finds its deepest pool, then stress-tests my planned size against the exit. Verdict: CAUTION — and every deduction is explained: thin reserve, young pool, unverified market cap.” |
| 0:55–1:20 | Zoom stat grid + size-vs-impact table | “The math is transparent and shown in the app. Constant-product model: buy impact is size over quote reserve; sell shortfall is size over quote reserve plus size. Here are my maximum sizes for one, three and five percent impact.” |
| 1:20–1:40 | Staged exit plan box | “If I still want in, SizeSafe builds the exit before the entry: how many tranches, how big, and roughly how many hours to fully exit without dominating hourly volume.” |
| 1:40–2:05 | Paste BONK mint, size $500, analyze → PASS | “Same test on a deeper token — BONK, five hundred dollars. PASS, sub-one-percent impact both ways. Same tool, opposite answer: that's the point. Size is relative to the pool.” |
| 2:05–2:30 | Click “Run hourly backtest”; show table | “Finally, an hourly backtest from CoinGecko OHLCV: sell everything at plus fifty percent, versus a staged forty-thirty-thirty exit — with fees and slippage stated, and an honest ‘not enough data’ answer on thin pools instead of invented numbers.” |
| 2:30–2:50 | Export decision log; footer attribution; end card | “Every analysis exports to a decision log. Read-only, no wallet, no signing. Data by CoinGecko API. SizeSafe Solana: check the exit before you enter.” |

## Shot list / recording checklist

- [ ] Browser: only the demo tab visible; no bookmarks bar, no personal tabs,
      no wallet extension popups, notifications off.
- [ ] No API keys, `.env`, terminal history or personal data on screen.
- [ ] Trending table loaded before recording (avoid long spinners).
- [ ] Thin-pool example chosen in advance; verify its verdict still shows
      CAUTION/FAIL on recording day (pools move fast).
- [ ] BONK $500 analysis verified PASS-ish before recording; adjust size if
      liquidity shifted.
- [ ] Backtest pool has ≥48 hourly candles so results render.
- [ ] Cursor movements slow; pause ~1s on verdict badge and impact table.
- [ ] End card (last 3s): project name + repo/demo URL + “Data by CoinGecko API”.
- [ ] Export ≤3:00 total; upload YouTube (unlisted is fine if rules allow),
      Loom or X; paste link into `docs/SUBMISSION.md` and the Superteam form.

## If live data is rate-limited while recording

Wait 60 seconds (cache + backoff usually recover), or record the analysis
segment using the deep link `/?mint=<MINT>&sizeUsd=500` after a successful
pre-load. Never substitute mock data without saying so on screen.
