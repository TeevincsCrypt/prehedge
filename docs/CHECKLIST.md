# Development checklist

Legend: ✅ done & verified · 🟡 done, awaiting external dependency · ⬜ not started

## Phase 1: research & foundation
- ✅ PREDICT pm-AMM: SDK `@pm-amm/sdk@0.2.0`, program `GV1F…N16y` (devnet + mainnet), mUSDC mint, faucet, hackathon kit
- ✅ Verified on-chain: ~2.6k markets on devnet, ~310 live
- ✅ Pyth: Hermes needs an API key → use on-chain push accounts instead (verified on both clusters)
- ✅ Next.js 16 / React 19 / Tailwind 4 scaffold, single copy of web3.js 1.99

## Phase 2: core product
- ✅ Landing page (live preview, live stats)
- ✅ Wallet Adapter (Phantom, Solflare, Standard) + devnet demo wallet
- ✅ Overview dashboard, position management (on Trade), risk calculations
- ✅ Hedge discovery (filters: asset, type, expiry, probability, liquidity, terms)
- ✅ What-if simulator (slider, presets, basis-risk override)

## Phase 3: blockchain integration
- ✅ Market discovery from program accounts
- ✅ Exact quotes (accrual + fee), tested against SDK math
- ✅ Swap tx: simulate → sign → send → confirm → verify deltas
- ✅ Claim winnings tx
- ✅ Positions from on-chain token balances
- ✅ Fee sponsorship relayer (faucet SOL reserve is empty)
- 🟡 Live swap executed from the UI: blocked on devnet SOL for the sponsor/builder wallet
- 🟡 PRE-HEDGE Pyth-terms markets created on devnet: same blocker
- 🟡 End-to-end resolve + claim on a short-dated market: same blocker

## Phase 4: Smart Hedge Engine
- ✅ Relevance, protective side, exact-quote sizing, coverage, flags, score, explanations

## Phase 5: polish
- ✅ Responsive (mobile drawer, stacked layouts), loading, empty and error states, tooltips
- ✅ Light "operator console" design per the reference; top-bar navigation (no sidebar), mobile drop-down menu

## Phase 5b: mainnet
- ✅ Mainnet-beta is the default cluster (real USDC); devnet kept behind `NEXT_PUBLIC_CLUSTER=devnet`
- ✅ Demo wallet, faucet and fee sponsorship disabled on mainnet
- ✅ `/api/rpc` relay (public mainnet RPC returns 403 to browsers); allow-listed methods, rate-limited
- ✅ HTTP-polling confirmation with re-broadcast (no websocket needed); priority fee + right-sized compute on mainnet
- ✅ On-chain oracle terms for `tripwire` markets (decoded, validated, unit-tested on live accounts)
- ✅ Mainnet $1 buy simulated end to end through the relay (no funds moved)
- ⬜ First real mainnet trade from the UI (needs a wallet with USDC + SOL)
- ⬜ More mainnet liquidity: only 2 live markets (~$5–6 pool value each) as of Dec 3

## Phase 5c: perps trading (Jupiter Perpetuals)
- ✅ Venue check on mainnet: Jupiter Perps active (Drift: only failing calls for 3.5 days; Flash Trade: no successful trades in 33 h)
- ✅ IDL read from the program's on-chain IDL account; trimmed copy committed
- ✅ Account decoders (Position, Custody, Pool, Doves Ag oracle), PDAs verified against real addresses
- ✅ Open/close market-request builders; rebuilds a real USDC→BTC long request byte for byte
- ✅ Keeper behaviour traced on real requests (filled in 0–1 s; refunds via closePositionRequest)
- ✅ Open long, open short and close requests simulated successfully on mainnet through `/api/rpc`
- ✅ Trade page (market cards, order ticket, preview chart with protection, positions table, close dialog)
- ✅ On-chain positions feed the Trade positions table / Overview / hedge engine as "verified on-chain"
- ✅ Exposure tab merged into Trade: one positions table (Jupiter + manual), stress scenarios per row, engine settings dialog; `/app/exposure` redirects (308) to `/app/trade`
- ⬜ First real signed perp trade from the UI (needs a wallet with USDC + SOL)

## Phase 5d: networks & polish
- ✅ Mainnet / Testnet switch (two deployments of one codebase; same-page jump; RPC health dot); testnet banner
- ✅ Official SOL / ETH / BTC token logos
- ✅ Tripwire touch settlement confirmed on-chain (touch record + liquidity withdrawal); touched markets kept for holders, excluded from hedges

## Phase 6: testing
- ✅ 65 unit tests (`npm test`)
- ✅ Production builds (webpack + Turbopack)
- ✅ Headless-browser smoke tests of every page (no console errors)
- 🟡 Real devnet trade via UI (see above)

## Phase 7: submission
- ✅ README, architecture, bounty write-up, demo script
- ⬜ Vercel deployment (needs the user's Vercel account)
- ⬜ Public GitHub repository visibility (the user's decision)
- ⬜ Screenshots / demo video
