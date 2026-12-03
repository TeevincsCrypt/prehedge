# Demo script (≈ 3 minutes)

1. **Landing (15 s).** "Trade the upside. Hedge the downside." Drag the hero slider. The preview is a $1,000 5x SOL long at the **live Pyth price**, protected by the engine's **live quote** on a real pm-AMM market. Point at the live strip: thousands of pm-AMM markets, read on-chain.
2. **Connect (10 s).** Launch app → Connect → Phantom or Solflare on **Mainnet**, holding a few USDC and ~0.01 SOL. (On a devnet build: the 1-tap demo wallet, funded by the PREDICT faucet.)
2b. **Trade a perp (30 s).** Open **Trade**: pick SOL, Long, $10–25 collateral, 3x. Point at the preview chart (liquidation line, P&L with vs. without protection) and the "Protect this trade" cards. Sign; the request is filled by a Jupiter keeper in about a second and the position appears under "Your Jupiter positions", verified on-chain. Click **Protect it now** to buy the suggested pm-AMM hedge.
3. **Positions (30 s).** On Trade, under "Your positions", click **Add manual** for a perp held elsewhere (SOL LONG, $1,000, 5x). Show:
   - collateral $200 and the estimated liquidation (labelled *estimated*)
   - the expandable adverse-scenario row (chevron)
   - Jupiter positions above it, marked *Verified on-chain*
   - the **Manual · self-declared** badge
4. **Hedge discovery (30 s).** The "Best available protection" cards show cost, payout, coverage at stress and score. Click **Why?** to show the deterministic numbers and the basis-risk flags (gap zone, resolver, expiry mismatch).
5. **Buy protection (40 s).** Click Review hedge to open the trade dialog:
   - the protective side is preselected
   - the **exact quote**: 2% fee, impact, min received at 1% slippage
   - the resolution terms
   - the combined P&L preview

   Tick the risk acknowledgement, click **Buy**, and watch the stages run: simulate → sign → confirm. The result shows the **verified** amounts and a Solscan link.
6. **Simulator (40 s).** Move SOL from spot down to −15%. The grey dashed line is unprotected; the coral line is with PRE-HEDGE. Click **Flash crash**. Then switch "Resolution" to **Doesn't pay** to show basis risk honestly.
7. **Protection and Activity (15 s).** The outcome tokens are read from the wallet on-chain, with status. After resolution, **Claim**. The Activity page shows the on-chain pm-AMM history for the wallet.

Closing line: *"The pm-AMM turns a probability into a premium. PRE-HEDGE turns that premium into protection for your perp."*
