## Trade the upside. Hedge the downside.

Perp traders are one wick away from liquidation. Closing kills the upside, and a stop-loss can fill at the worst price. **PRE-HEDGE keeps the trade open and adds event-based protection**: a PREDICT pm-AMM outcome token that pays if your adverse move happens, sized against your exact position.

**Live:** [prehedge.vercel.app](https://prehedge.vercel.app) (mainnet) · [prehedge-testnet.vercel.app](https://prehedge-testnet.vercel.app) (1-tap demo wallet, free test USDC)
**Code:** [github.com/teevincscrypt/prehedge](https://github.com/teevincscrypt/prehedge) (MIT)

### The flow
`trade → identify risk → find hedge → buy protection → monitor`

1. **Trade:** open SOL, ETH or BTC longs and shorts on **Jupiter Perpetuals** (mainnet). Size, liquidation price and every fee are shown before you sign. Positions are read back on-chain and marked *verified*.
2. **Find a hedge:** the Smart Hedge Engine scans every live pm-AMM market with a price threshold and ranks hedges for that exact position.
3. **Buy:** an exact quote (cost, tokens, 2% fee, price impact, payout), the resolution terms, and your combined perp + hedge result. One signature.
4. **Monitor:** Net P&L now (perps + hedges), coverage at stress, a simulator with a "hedge doesn't pay" case, and a Protection page where you can sell hedges back early or claim winnings.

### How it works
- **Jupiter Perps client from the on-chain Anchor IDL** (there is no TS SDK).
  - A Borsh codec on DataView, PDAs for positions and requests, and market requests filled by keepers in about 1 s.
  - The open request is rebuilt **byte for byte** against a real mainnet transaction.
- **PREDICT pm-AMM integration.**
  - Markets are discovered with `getProgramAccounts`.
  - Terms are ranked by trust: on-chain oracle terms decoded from the `tripwire` program, a published Pyth rule, or parsed from the title (flagged).
  - Tripwire touch records are decoded, so touched markets leave the hedge list.
- **Exact quotes:** a port of PREDICT's quote math (accrual-rescaled reserves, fees, price impact, `minOutput`), unit-tested against the SDK.
- **One transaction pipeline:** simulate → right-size compute + priority fee → sign → send → confirm with re-broadcast → **verify amounts from the confirmed tx's token balances**.
- **Prices:** Jupiter's Doves oracle (decoded from raw bytes, checked by feed id) or Pyth, whichever is fresher, labelled by source.
- **Deterministic hedge engine:**
  - Perp P&L is linear on notional; hedges are digital payouts.
  - Combined P&L = perp + payout − premium, plus a coverage ratio.
  - Basis-risk flags: strike gap, touch vs close, resolver, expiry, liquidity, stale price.

**Stack:** Next.js 16, React 19, TypeScript, @solana/web3.js, Wallet Adapter, Tailwind 4. **69 Vitest tests**, including codecs on live mainnet fixtures.

### Honest by design
- Mainnet shows only real on-chain positions. Manual positions exist only on testnet and are always labelled *Manual*.
- Hedges are prediction-market positions, **never presented as insurance**. Every buy requires an explicit acknowledgement.
- No keys in the frontend. RPC keys stay server-side behind an allow-listed relay, and the devnet fee sponsor only co-signs pm-AMM swaps that pass a tested policy.
- No fake data, users or volume.

### Proof
- Real devnet hedge purchase from the demo: [transaction on Solscan](https://solscan.io/tx/5cbMy9yg2QE8aZviUuPAJFTxy3RLw5nebyLVfSP74jRoSxhvURexxYcg9GR6jV4XDYVduR2x5U3v4JbfBtyex1LB?cluster=devnet). The app verified −10 mUSDC and +23.61 YES from its token balances.
- Videos:
  - [demo walkthrough](https://github.com/teevincscrypt/prehedge/blob/main/brand/video/prehedge-demo.mp4)
  - [technical walkthrough](https://github.com/teevincscrypt/prehedge/blob/main/brand/video/prehedge-technical.mp4)

### Current limits
- Mainnet pm-AMM liquidity is very thin today, and no live mainnet market fits a perp hedge right now (the app says so instead of inventing one). That is why the full hedge flow is demonstrated on testnet.
- Jupiter Perps is mainnet-only, so testnet positions are entered by hand.
- Unaudited hackathon software.

### Why it matters
Prediction markets give traders a missing primitive: **time-bounded, conditional protection you can buy and sell any time**. PRE-HEDGE turns that into one click for perp traders. It also gives pm-AMM markets real demand: hedgers who need them. Next steps: seed deep SOL, ETH and BTC hedge markets on mainnet (creator fees fund them), add automatic re-hedging as positions change, and offer the engine as an API to perp venues and wallets.
