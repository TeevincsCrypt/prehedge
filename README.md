<p align="center"><img src="public/logo.svg" width="120" alt="PRE-HEDGE logo"></p>

# PRE-HEDGE

**Trade the upside. Hedge the downside.**

<p align="center">
  <a href="https://prehedge.vercel.app"><b>Live app (mainnet)</b></a> ·
  <a href="https://prehedge-testnet.vercel.app"><b>Live app (testnet)</b></a> ·
  <a href="brand/video/prehedge-demo.mp4"><b>Demo video (4:27)</b></a> ·
  <a href="brand/video/prehedge-technical.mp4"><b>Technical video (3:27)</b></a> ·
  <a href="brand/video/prehedge-launch.mp4">Launch video (0:36)</a>
</p>

PRE-HEDGE lets you **trade perps and hedge them in one place** on Solana. Open a leveraged SOL, ETH or BTC position on **Jupiter Perpetuals**, and PRE-HEDGE finds and buys **event-based protection** on the **PREDICT pm-AMM**: outcome tokens that pay out when your adverse move happens.

**The problem:** perp traders are one wick away from liquidation. Closing the trade kills the upside, and a stop-loss can fill at the worst price.
**The fix:** keep the position open and buy a small outcome token that pays if the bad move happens, sized against your exact position.
**The result:** perp + hedge in one view: what it costs, what it pays, and your combined P&L at every price.

> Built for the Solana **Perps & Prediction Markets** hackathon. It targets the main track and the **PREDICT "Best use of the pm-AMM"** bounty.
> Runs on **Solana mainnet-beta** with real USDC by default (`NEXT_PUBLIC_CLUSTER=devnet` switches to the devnet test build with mock USDC).
> Unaudited hackathon software: prediction-market positions can lose 100% of the premium.

```
TRADE  →  IDENTIFY RISK  →  FIND HEDGE  →  PURCHASE PROTECTION  →  MONITOR EXPOSURE
```

| | Link | What it is |
|---|---|---|
| 🟢 Mainnet | **[prehedge.vercel.app](https://prehedge.vercel.app)** | Real money: Jupiter Perps + PREDICT pm-AMM with USDC. Only on-chain positions; no demo or manual trades |
| 🧪 Testnet | **[prehedge-testnet.vercel.app](https://prehedge-testnet.vercel.app)** | Same app on Solana devnet: 1-tap demo wallet with free test USDC and hundreds of live pm-AMM markets |
| 🎬 Demo | [`brand/video/prehedge-demo.mp4`](brand/video/prehedge-demo.mp4) ([captions](brand/video/prehedge-demo.srt)) | 60-second pitch, then a narrated walkthrough of the full flow, including a real devnet hedge purchase |
| 🛠 Technical | [`brand/video/prehedge-technical.mp4`](brand/video/prehedge-technical.mp4) ([captions](brand/video/prehedge-technical.srt)) | Architecture, Jupiter Perps client, pm-AMM integration, hedge maths, safety and proof, with real code |

The **Mainnet / Testnet** switch in the top bar moves between the two sites on the same page.

---

## Try it in 2 minutes

**Testnet (no wallet or money needed):**

1. Open **[prehedge-testnet.vercel.app/app](https://prehedge-testnet.vercel.app/app)** and pick **Connect → Instant demo wallet**. It is funded with test USDC by the PREDICT faucet.
2. **Trade → Add manual:** enter a SOL long (e.g. $1,500 at 5x). Jupiter Perps is mainnet-only, so testnet positions are entered by hand and labelled *Manual*.
3. **Markets** (or the 🛡 button on the position): pick a "SOL below …" market and open **Hedge**. The dialog shows the exact quote, the 2% fee, price impact, the resolution terms and your combined perp + hedge result. Tick the acknowledgement and buy.
4. **Overview** shows exposure, **Net P&L now** (perp + hedges), modelled downside and coverage. **Simulator** stress-tests it, including a "hedge doesn't pay" case.
5. **Protection** lists every outcome token your wallet holds, read from the chain. **Sell** any of them back to the pool early, or claim when it wins.

**Mainnet (real USDC):**

1. Open **[prehedge.vercel.app/app/trade](https://prehedge.vercel.app/app/trade)** and connect Phantom or Solflare (a little SOL for fees, plus USDC).
2. Open a SOL, ETH or BTC long or short. A Jupiter keeper fills it in about a second and it appears as **Verified on-chain**.
3. **Protect this trade** lists live pm-AMM hedges for that exact position, or says plainly when none fits.

---

## What works today (verified)

| Area | Status | Notes |
|---|---|---|
| Wallets | ✅ | Phantom, Solflare and any Wallet Standard wallet. On devnet only: a **1-tap demo wallet** funded by the PREDICT faucet |
| Prices | ✅ | **Pyth on-chain push-feed accounts** (PriceUpdateV2) on mainnet-beta (devnet build: both clusters, freshest wins); **staleness is shown** |
| Market discovery | ✅ | Every account of the pm-AMM program (`getProgramAccounts`). Terms come from, in order: PRE-HEDGE's registry, **on-chain oracle terms** (the `tripwire` wrapper program's `TWWIRE01` accounts: Pyth feed, strike, direction, validated against the market), or the title (labelled "parsed") |
| Exact quotes | ✅ | Port of PREDICT's official quote helper: accrual-rescaled reserves, 2% fee, price impact, `minOutput`. Unit-tested against the SDK math |
| Trading | ✅ | Official SDK `ix.swap` plus idempotent YES/NO ATA creation. Flow: **simulate → (mainnet: right-size compute + small priority fee) → user signs → send → confirm by polling with re-broadcast → verify amounts from the confirmed tx**. A $1 mainnet buy simulates cleanly (~656k CU, fee ≈ 0.000045 SOL) |
| Claims | ✅ | `claim_winnings` for resolved, winning positions |
| Smart Hedge Engine | ✅ | Deterministic sizing with exact quotes, coverage ratios, basis-risk flags and ranking. Tested |
| What-If Simulator | ✅ | Price slider, presets, a "doesn't pay" basis-risk override, two-line chart and KPIs |
| RPC relay | ✅ | `/api/rpc` forwards an allow-list of read/send methods to the server-side `RPC_URL` (the public mainnet RPC rejects browsers; keeps API keys private) |
| Fee sponsorship | ✅ devnet only | Relayer that co-signs **only** as fee/rent payer for pm-AMM swap and claim txs (policy unit-tested). Never enabled on mainnet |
| PRE-HEDGE markets + Pyth resolver | ✅ code, devnet | `scripts/create-markets.cjs` and `scripts/resolve-markets.cjs` (devnet; mainnet markets would need real USDC liquidity) |
| Perps trading (Jupiter Perpetuals) | ✅ mainnet | **Trade** page: open/close SOL, ETH, BTC longs and shorts with USDC (1.1–50x). One user-signed *market request* per trade (built from Jupiter's on-chain IDL, no SDK); Jupiter keepers fill it at their oracle price within ~1 s or refund it. Open & close requests simulated successfully on mainnet; the builder reproduces a real request byte for byte |
| Verified positions | ✅ mainnet | Your Jupiter position accounts are read on-chain (size, entry, collateral, borrow fee, estimated liquidation) and feed the positions table on Trade, Overview, the hedge engine and the simulator as **verified on-chain**. Positions you type in stay labelled "Manual" |
| Sell hedges early | ✅ | **Protection** page: sell any outcome token back to the pool before expiry with an exact quote (single or **Sell all**). Simulated on mainnet |
| Net P&L now | ✅ | Overview: live perp P&L (Jupiter, after borrow fees) + hedges marked at their pool price, in total and per asset |
| Touch settlement | ✅ | Touched `tripwire` markets are kept (not dropped), shown as "Touched · awaiting resolution", and no longer offered as hedges |
| Mainnet / Testnet switch | ✅ | Two deployments of the same code; the switch opens the same page on the other network |
| Live marks | ✅ mainnet | Jupiter's Doves oracle accounts (what Jupiter executes at, updated every second) are used when fresher than Pyth's push feeds, and labelled as such |

---

## Why the pm-AMM is the right primitive

A hedge is a **time-bounded, conditional payout**. The pm-AMM (Paradigm, Moallemi & Robinson 2024) is built for exactly that:

- **Price is the cost of protection.** `P = Φ((y−x)/L_eff)` is a probability. A YES at 12¢ on "SOL below $66" is a 12% premium for a $1 digital payout, which any trader can read.
- **Liquidity lasts as long as the hedge does.** `L_eff = L₀·√(T−t)` gives LPs uniform loss-vs-rebalancing, so pools keep quoting up to expiry, when hedgers need them most.
- **Tradable from t = 0, exit any time.** Every market has a pool from creation. Hedgers can buy protection and sell it back before expiry, with no order book to bootstrap.
- **Composable.** PRE-HEDGE does not build an AMM. It composes the official program, SDK instructions and quote math, and adds the perp-aware risk layer on top.

How deep the integration goes:

- PRE-HEDGE **creates** pm-AMM markets (`createMarket`) with published, oracle-based settlement terms.
- It **trades** them (`swap`) and **settles** them (`resolveMarket` via the Pyth resolver, then `claimWinnings`).
- It **reads** the whole market set to discover third-party hedges.

---

## Architecture

```
Browser (Next.js 16, React 19, Tailwind 4)
 ├─ Wallet Adapter (Phantom/Solflare/Standard) ─┐
 ├─ Devnet-only demo wallet (localStorage) ─────┴─► AppSigner (signTransaction only)
 ├─ Jupiter Perps       (src/lib/perps/*)       IDL codec, PDAs, request builders, fee/liq maths, keeper wait
 ├─ Smart Hedge Engine  (src/lib/risk/*)        deterministic, unit-tested
 ├─ Exact quote math    (src/lib/pmamm/quote)   port of PREDICT helper
 └─ Tx pipeline         (src/lib/pmamm/trade)   build → simulate → sign → send → confirm → verify
          │                                      ▲
          │ JSON-RPC via /api/rpc relay          │ optional fee co-signature (devnet)
          ▼                                      │
 Solana mainnet-beta ── pm-AMM program GV1F…N16y │   tripwire oracle wrapper 2sH4…GN5m
                     ── Jupiter Perps PERPH…QJu (requests → keepers fill at Doves oracle price)
          ▲                                      │
Next.js server routes                            │
 ├─ /api/rpc      allow-listed JSON-RPC relay to RPC_URL (no getProgramAccounts)
 ├─ /api/markets  getProgramAccounts → registry / on-chain oracle terms / title → Pyth prices (15 s cache)
 └─ /api/sponsor  policy-checked fee/rent co-signer (devnet only) ─┘

Operator scripts (Node, builder keypair — never in the browser)
 ├─ scripts/create-markets.cjs   create Pyth-terms hedge markets → data/prehedge-markets.json
 └─ scripts/resolve-markets.cjs  read Pyth at expiry → resolveMarket (authority-only)
```

Key files:

- `src/lib/perps/jupiter.ts`: Jupiter Perps constants, account decoders, open/close request builders, borrow-fee and liquidation maths (tested on live mainnet accounts and a real transaction)
- `src/lib/perps/trade.ts`: sign → send → wait for the keeper (filled or refunded)
- `src/lib/risk/perp.ts`: notional vs collateral, linear P&L, liquidation (estimated or declared), stop-loss
- `src/lib/risk/hedge.ts`: digital payoffs, protective side, combined P&L and coverage
- `src/lib/risk/engine.ts`: the Smart Hedge Engine
- `src/lib/pmamm/quote.ts`: exact pm-AMM quotes
- `src/lib/pmamm/trade.ts`: transaction construction, simulation, error mapping and verification
- `src/lib/markets/tripwire.ts`: decoder + validation for on-chain oracle terms, tested on live mainnet accounts
- `src/lib/markets/parse.ts`: title → terms parser, tested on real titles
- `src/lib/pyth.ts`: on-chain Pyth reader
- `src/lib/sponsor-policy.ts`: fee-sponsor allow-list

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/PREDICT-BOUNTY.md`](docs/PREDICT-BOUNTY.md) · [`docs/DEMO.md`](docs/DEMO.md) · [`docs/CHECKLIST.md`](docs/CHECKLIST.md)

---

## Financial correctness

- **Perp P&L is linear on notional**: `long = N·(P/E − 1)`. It is *not* multiplied by leverage again. Leverage sets collateral (`N/L`) and the liquidation price. After liquidation, the loss is capped at collateral.
- **Hedges are digital**: each winning token pays exactly 1 collateral unit (`claim_winnings`). Combined P&L = perp + payout − premium.
- **Coverage ratio** = (payout − premium) / perp loss at the same price.
- The brief's illustrative table is reproduced exactly in `src/lib/risk/hedge.test.ts`.
- **Basis risk is explicit.** Every recommendation carries flags for:
  - the unhedged gap between spot and strike
  - touch-vs-close wording
  - third-party resolver
  - expiry before or after your horizon
  - thin liquidity and under-sizing
  - liquidation before the trigger
  - stale price

```bash
npm test        # 69 tests: perp maths, Jupiter Perps codec on live accounts, quotes vs SDK, sell quotes, net P&L, parser on real titles, oracle terms, hedge table, engine, sponsor policy
```

---

## Running locally

```bash
npm install
cp .env.example .env.local   # set RPC_URL to a mainnet RPC (Helius, Triton, QuickNode…)
npm run dev                   # http://localhost:3000
```

Use Phantom or Solflare on **Mainnet** with a little SOL (fees ≈ 0.00005 SOL per trade, plus ~0.002 SOL refundable rent per new outcome-token account) and USDC.

**Mainnet and testnet side by side:** deploy this repo twice (e.g. two Vercel projects), one with `NEXT_PUBLIC_CLUSTER=mainnet-beta` and one with `NEXT_PUBLIC_CLUSTER=devnet`, and give both the two `NEXT_PUBLIC_*_APP_URL` values. Separate sites keep real-money and test state (wallet storage, positions, activity) apart; the testnet site shows a "Testnet · test tokens" banner.

For the devnet test build, set `NEXT_PUBLIC_CLUSTER=devnet`: wallets in Devnet mode, a 1-tap demo wallet, mUSDC from the PREDICT faucet, and optional fee sponsorship.

### Environment variables

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLUSTER` | public | `mainnet-beta` (default) or `devnet`. The demo wallet, faucet and sponsorship exist only on devnet |
| `RPC_URL` | server, **secret** | **Strongly recommended on mainnet.** Used by `/api/markets`, `/api/sponsor` and the `/api/rpc` browser relay. The public mainnet RPC rate-limits hard |
| `NEXT_PUBLIC_RPC_URL` | public | Optional. Browser talks to this directly instead of the relay (the key is visible to everyone) |
| `NEXT_PUBLIC_MAINNET_RPC_URL` | public | Devnet build only: read-only mainnet RPC for Pyth accounts |
| `NEXT_PUBLIC_MAINNET_APP_URL` / `NEXT_PUBLIC_DEVNET_APP_URL` | public | URLs of the mainnet and testnet deployments, used by the **Mainnet / Testnet** switch. Default to `https://prehedge.vercel.app` and `https://prehedge-testnet.vercel.app`; set both to `none` to hide the switch in a fork |
| `SPONSOR_SECRET_KEY` | server, **secret** | Devnet fee-sponsor keypair (base58 or JSON array). Leave unset to disable |
| `BUILDER_KEYPAIR` | scripts | Path to the market-creator / resolver keypair (default `.secrets/builder-wallet.json`, gitignored) |

No secret is ever sent to the browser. Keypairs are gitignored.

### Operating PRE-HEDGE markets

```bash
# create Pyth-terms hedge markets (builder wallet needs ~0.05 devnet SOL per market)
node scripts/create-markets.cjs \
  --spec SOL:below:66:2026-12-09T00:00Z:150 \
  --spec SOL:below:62:2026-12-09T00:00Z:150

# keeper: capture the first Pyth update at/after each expiry and resolve on-chain
node scripts/resolve-markets.cjs --watch
```

Each market's rule is stored in `data/prehedge-markets.json`. For example:

> Resolves YES iff the Pyth SOL/USD price (push feed `7UVim…`) at the first update with `publish_time ≥ expiry` is strictly below $66; otherwise NO.

The resolver records the observed price, its `publish_time`, how late it was observed, and the resolve tx. It refuses to auto-resolve on observations more than 120 s late.

---

## Honest limitations

- **Perps run on Jupiter, not PRE-HEDGE.** PRE-HEDGE builds and you sign the request; Jupiter's keepers execute it (or refund it). Jupiter publishes no TypeScript SDK, so requests are built from its on-chain IDL. The Doves oracle layout was decoded from live accounts and is validated by feed id. Liquidation prices are PRE-HEDGE's estimate (leverage reaching Jupiter's 500x maximum); Jupiter's own figure can differ slightly. Positions from other perp venues can still be entered manually and stay labelled "Manual".
- **The pm-AMM has no oracle.** Every market is resolved by its authority. Markets whose authority is the `tripwire` program carry Pyth terms on-chain; that program publishes no IDL, so its layout was decoded from live accounts and cross-checked (strike ±5% around one reference, direction vs. title sign, end time, authority PDA). Settlement is on a **touch**: observed live on 2026-12-03, when SOL crossed the −5% strike the program recorded the price and time in its account and withdrew the pool's liquidity; PRE-HEDGE reads that record, stops offering the market as a hedge and shows held tokens as "Touched · awaiting resolution". PRE-HEDGE's own markets use a published Pyth rule and an auditable resolver. Everything else is labelled "parsed from title".
- **Pyth push feeds update on deviation/heartbeat**, so BTC and ETH can be hours stale on mainnet. PRE-HEDGE then uses Jupiter's oracle (labelled); on devnet the age is shown and stale prices are flagged in the engine.
- **Mainnet liquidity is thin.** At the time of writing (December 2026) the pm-AMM has only a handful of live mainnet markets, with a few dollars of pool value each: a $10 order can move the price 20–30 points. That is why the full hedge flow is demonstrated on testnet. Seeding deeper mainnet hedge markets (`scripts/create-markets.cjs`) is the next step. The engine caps price impact and the trade dialog warns. When no live markets exist, the app says so rather than inventing any.
- **Real money.** Trades use real USDC and are final. Fees are paid by the user's wallet; there is no sponsorship on mainnet.
- Prediction-market positions are **not insurance** and can lose 100% of the premium.

## Media

- Demo walkthrough: [`brand/video/prehedge-demo.mp4`](brand/video/prehedge-demo.mp4), with captions in [`prehedge-demo.srt`](brand/video/prehedge-demo.srt). How it was made: [`brand/video/demo-src`](brand/video/demo-src). Voice: Kokoro TTS (Apache 2.0). Music: original.
- Technical walkthrough: [`brand/video/prehedge-technical.mp4`](brand/video/prehedge-technical.mp4), captions in [`prehedge-technical.srt`](brand/video/prehedge-technical.srt), sources in [`brand/video/tech-src`](brand/video/tech-src).
- Launch video: [`brand/video/prehedge-launch.mp4`](brand/video/prehedge-launch.mp4)
- Logo and X assets: [`public/logo.svg`](public/logo.svg), [`brand/x`](brand/x)

## License

MIT
