# Architecture

## Data sources and trust

| Function | Source | Notes |
|---|---|---|
| Spot price (display, engine, simulator) | Pyth push-feed accounts (PriceUpdateV2) on mainnet-beta (devnet build: both clusters, freshest wins) | Hermes HTTP now requires an API key, so we read on-chain. The feed id inside the account is checked. Age is shown; > 15 min is "stale" |
| Market list and state | pm-AMM program accounts via RPC | Server cache of 15 s; the last good snapshot is served on RPC failure, with its `fetchedAt` |
| Quote at trade time | **Fresh** `fetchMarket` right before quoting; refreshed every 10 s while the dialog is open | Never trades on a cached quote |
| Trade result | Pre/post token balances from the confirmed transaction | "Verified" amounts in Activity |
| Positions held | `getParsedTokenAccountsByOwner`, joined to market YES/NO mints | On-chain, not local |
| Settlement | `Market.resolved` / `winningSide` on-chain | Never inferred by the app |
| Perp positions | User-declared (localStorage) | Labelled "Manual" |

A display price feed is **not** assumed to resolve markets. Resolution follows each market's authority. PRE-HEDGE-created markets publish a Pyth rule and are resolved by the keeper in `scripts/resolve-markets.cjs`.

## Transaction pipeline (`src/lib/pmamm/trade.ts`)

1. **Build:**
   - `ComputeBudget(1.4M CU)`
   - idempotent ATA creation for USDC, YES and NO (`ix.swap` needs both outcome ATAs)
   - `client.ix.swap({ amountIn, minOutput, creatorAuthority })`
2. **Fee payer:** the user. On mainnet the user always pays; after simulation the compute limit is set to 1.2× the units used and a 50,000 µlamport/CU priority fee is added (≈ 0.00004 SOL per swap). On devnet, if the user has under 0.008 SOL, the sponsor pays instead (policy-checked server-side, and the returned message is compared byte-for-byte).
   Confirmation polls `getSignatureStatuses` and re-broadcasts the signed bytes until the blockhash expires, so it works through the HTTP-only `/api/rpc` relay.
3. **Simulate:** failures are mapped to readable errors before anything is signed.
4. **Sign:** the user's wallet signs. A per-dialog in-flight lock blocks duplicate submissions.
5. **Send and confirm** with blockhash + `lastValidBlockHeight`. On-chain errors are surfaced.
6. **Verify:** the parsed transaction's token-balance deltas are stored in the Activity log.

## Smart Hedge Engine (`src/lib/risk/engine.ts`)

**Inputs:** position (asset, side, notional, entry, leverage, liquidation, stop, horizon), live markets, spot, settings (coverage target, stress move, max spend).

1. **Stress price:** `spot·(1 ∓ stressMove)`, capped at the liquidation price.
2. **Relevance:** the protective side must pay at a deep adverse price and must not pay at a deep favourable one. The strike must be within 45% of spot.
3. **Protective side:**
   - long → YES on "below K", or NO on "above K"
   - short → the mirror image
4. **Sizing:** binary-search the spend `a` so that `quote(a).out − a ≥ coverageTarget × loss(stress)`. The search respects `maxSpend` and keeps price impact ≤ 12 pts.
5. **Metrics:**
   - cost, fee, tokens and average price
   - implied probability and price impact
   - payout, net if paid, and max loss (= premium)
   - coverage at the trigger and at stress
6. **Flags:** gap zone, ITM, touch/unspecified wording, third-party resolver, expiry early/late, liquidity, under-sizing, liquidation before trigger, stale price.
7. **Score (0–100):** coverage 45 + payout multiple 20 + strike proximity 20 + terms quality 15, minus flag penalties.

The engine never executes trades.

## Security notes

- No private keys on the server except the optional **devnet** sponsor and the operator scripts' builder key, both of which come from env/files that are gitignored.
- The sponsor co-signs only as fee/ATA-rent payer. The allow-list:
  - ComputeBudget limit only (no priority fee)
  - ATA create for accounts owned by the trader
  - exactly one pm-AMM `swap` or `claim_winnings`, signed by the trader, with the sponsor absent from its accounts
- The sponsor is rate-limited per trader and disabled on mainnet.
- Slippage tolerance is capped at 5%. Amount input is validated (≤ 6 decimals). Risk acknowledgement is required before signing.
