# PREDICT bounty: why the pm-AMM is central to PRE-HEDGE

## One-paragraph pitch

Perpetual traders are exposed to market moves 24/7. PRE-HEDGE lets them keep their directional exposure while buying **conditional protection** through prediction markets. The **pm-AMM is the outcome-token liquidity and execution layer** that makes this possible:

- every hedge PRE-HEDGE recommends is priced by the pm-AMM curve
- every hedge is bought with a pm-AMM `swap`
- every hedge is settled with `resolve_market` / `claim_winnings`

Without the pm-AMM there is no product.

## Integration depth

| pm-AMM capability | How PRE-HEDGE uses it | Where |
|---|---|---|
| `fetchAllMarkets(443)` | Discovers every live market; parses price-threshold terms for SOL/BTC/ETH | `src/lib/markets/service.ts` |
| Pricing curve `P = Φ((y−x)/L_eff)` with accrual | Exact quotes in all directions, fee-inclusive, using accrual-rescaled reserves (port of the official helper) | `src/lib/pmamm/quote.ts` |
| `ix.swap` (`usdcToYes` / `usdcToNo`) | Buys protection with slippage-bounded `minOutput`, user-signed | `src/lib/pmamm/trade.ts` |
| `ix.claimWinnings` | One-click claim on resolved winning hedges | `src/app/app/protection/page.tsx` |
| `send.createMarket` | Creates hedge markets with published Pyth settlement rules | `scripts/create-markets.cjs` |
| `send.resolveMarket` | Pyth-based resolver keeper (authority-only) | `scripts/resolve-markets.cjs` |
| `PM_AMM_ERRORS` / `mapAnchorError` | Human-readable failures (e.g. `SlippageExceeded 6007`) | `src/lib/pmamm/trade.ts` |
| Devnet faucet + burner pattern | 1-tap demo wallet for judges | `src/components/providers.tsx` |

## Why this market design suits hedging

1. **A probability is a premium.** The YES price *is* the cost per $1 of protection. The Smart Hedge Engine turns it into "spend $X, get $Y if SOL settles below $K, offsetting Z% of your modelled loss".
2. **Time-decaying liquidity (`L₀√(T−t)`) matches a hedge's lifetime.** LPs face uniform LVR, so pools stay tradable into expiry. That is exactly when a hedger buys, rolls or exits.
3. **Pools from t = 0.** A new strike or expiry is tradable as soon as it is created. PRE-HEDGE can open the strikes traders need (e.g. "SOL below −10% this week") and have them priced immediately.
4. **Exit before expiry.** Outcome tokens can be sold back to the pool (`yesToUsdc` / `noToUsdc`), so a hedge can be closed together with the perp.

## Traction

All traction is real on-chain activity: mainnet pm-AMM swaps in USDC signed by users of the deployed app. It is visible in the **Activity** page and on Solscan. We do not fabricate users, volume or fees. Fees are the protocol's 2% on the USDC leg, split DAO/creator. As creator of its own hedge markets, PRE-HEDGE earns the creator half, which is a direct business model.

## Business model

- Creator share (1%) of the pm-AMM fee on PRE-HEDGE-created hedge markets.
- Later: a protection-as-a-service API for perp venues (show "protect this position" next to every open position), LP vaults that underwrite hedge strikes, and automated rolling of expiring hedges.
