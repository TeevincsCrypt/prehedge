# PRE-HEDGE

**Trade the upside. Hedge the downside.**

PRE-HEDGE is a protection layer for perpetual traders on Solana. You keep your leveraged perp position, and PRE-HEDGE finds and buys **event-based protection** on the **PREDICT pm-AMM**: outcome tokens that pay out when your adverse move happens.

> Built for the Solana **Perps & Prediction Markets** hackathon. It targets the main track and the **PREDICT "Best use of the pm-AMM"** bounty.
> Runs on **Solana devnet** with mock USDC (mUSDC). Test tokens have no value.

```
TRADE  →  IDENTIFY RISK  →  FIND HEDGE  →  PURCHASE PROTECTION  →  MONITOR EXPOSURE
```

---

## What works today (verified)

| Area | Status | Notes |
|---|---|---|
| Wallets | ✅ | Phantom, Solflare and any Wallet Standard wallet, plus a **1-tap devnet demo wallet** funded by the PREDICT faucet (the pattern PREDICT recommends) |
| Prices | ✅ | **Pyth on-chain push-feed accounts** (PriceUpdateV2), read on both devnet and mainnet-beta; the freshest is used; **staleness is shown** |
| Market discovery | ✅ | Every live account of the pm-AMM program (`getProgramAccounts`, ~2.6k markets); titles parsed into strike terms (~100 live SOL/BTC/ETH hedge markets) |
| Exact quotes | ✅ | Port of PREDICT's official quote helper: accrual-rescaled reserves, 2% fee, price impact, `minOutput`. Unit-tested against the SDK math |
| Trading | ✅ | Official SDK `ix.swap` plus idempotent YES/NO ATA creation and a compute budget. Flow: **simulate → user signs → send → confirm → verify amounts from the confirmed tx** |
| Claims | ✅ | `claim_winnings` for resolved, winning positions |
| Smart Hedge Engine | ✅ | Deterministic sizing with exact quotes, coverage ratios, basis-risk flags and ranking. Tested |
| What-If Simulator | ✅ | Price slider, presets, a "doesn't pay" basis-risk override, two-line chart and KPIs |
| Fee sponsorship | ✅ | Devnet relayer that co-signs **only** as fee/rent payer for pm-AMM swap and claim txs (policy unit-tested) |
| PRE-HEDGE markets + Pyth resolver | ✅ code / ⏳ needs devnet SOL | `scripts/create-markets.cjs` and `scripts/resolve-markets.cjs` |
| Perp protocol integration | ❌ (manual) | Positions are **self-declared** and labelled "Manual" everywhere. Never shown as verified |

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
 ├─ Devnet demo wallet (localStorage keypair) ──┴─► AppSigner (signTransaction only)
 ├─ Smart Hedge Engine  (src/lib/risk/*)        deterministic, unit-tested
 ├─ Exact quote math    (src/lib/pmamm/quote)   port of PREDICT helper
 └─ Tx pipeline         (src/lib/pmamm/trade)   build → simulate → sign → send → confirm → verify
          │                                      ▲
          │ JSON-RPC (devnet)                    │ optional fee co-signature
          ▼                                      │
 Solana devnet ── pm-AMM program GV1F…N16y       │
          ▲                                      │
Next.js server routes                            │
 ├─ /api/markets  getProgramAccounts → parse terms → registry merge → Pyth prices (15 s cache)
 └─ /api/sponsor  policy-checked fee/rent co-signer (devnet only) ─┘

Operator scripts (Node, builder keypair — never in the browser)
 ├─ scripts/create-markets.cjs   create Pyth-terms hedge markets → data/prehedge-markets.json
 └─ scripts/resolve-markets.cjs  read Pyth at expiry → resolveMarket (authority-only)
```

Key files:

- `src/lib/risk/perp.ts`: notional vs collateral, linear P&L, liquidation (estimated or declared), stop-loss
- `src/lib/risk/hedge.ts`: digital payoffs, protective side, combined P&L and coverage
- `src/lib/risk/engine.ts`: the Smart Hedge Engine
- `src/lib/pmamm/quote.ts`: exact pm-AMM quotes
- `src/lib/pmamm/trade.ts`: transaction construction, simulation, error mapping and verification
- `src/lib/markets/parse.ts`: title → terms parser, tested on real devnet titles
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
npm test        # 51 tests: perp maths, quotes vs SDK, parser on real titles, hedge table, engine, sponsor policy
```

---

## Running locally

```bash
npm install
cp .env.example .env.local   # optional: RPC_URL, NEXT_PUBLIC_RPC_URL, SPONSOR_SECRET_KEY
npm run dev                   # http://localhost:3000
```

Use Phantom or Solflare in **Devnet** mode (Settings → Developer settings → Testnet mode), or click **Instant demo wallet**. Get mUSDC from the wallet menu ("Get test mUSDC"); it calls the PREDICT faucet.

### Environment variables

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLUSTER` | public | `devnet` (default). Sponsorship and the faucet are devnet-only |
| `NEXT_PUBLIC_RPC_URL` | public | Browser RPC. The public devnet RPC rate-limits, so a dedicated RPC is recommended |
| `NEXT_PUBLIC_MAINNET_RPC_URL` | public | Read-only mainnet RPC for Pyth accounts |
| `RPC_URL` | server | RPC for `/api/markets` and `/api/sponsor` |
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

- **Perp positions are manual.** No perp protocol integration has shipped yet. Positions are labelled as self-declared everywhere.
- **The pm-AMM has no oracle.** Every market is resolved by its authority. PRE-HEDGE's markets use a published Pyth rule and an auditable resolver. Third-party markets are labelled "parsed from title".
- **Pyth push feeds update on deviation/heartbeat**, so BTC and ETH can be hours stale. The UI shows the age, and stale prices are flagged in the engine.
- **Devnet only.** The same program runs on mainnet with real USDC; PRE-HEDGE does not enable mainnet trading in this build.
- Prediction-market positions are **not insurance** and can lose 100% of the premium.

## License

MIT
