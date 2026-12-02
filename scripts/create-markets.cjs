#!/usr/bin/env node
/**
 * Create PRE-HEDGE hedge markets on the PREDICT pm-AMM (devnet) from the builder wallet.
 *
 *   node scripts/create-markets.cjs                       # create the default set
 *   node scripts/create-markets.cjs --spec SOL:below:66:2026-12-09T00:00Z:150
 *   node scripts/create-markets.cjs --dry-run
 *
 * Each market is a European digital on a Pyth price: it resolves YES iff the Pyth <ASSET>/USD
 * push-feed price at the first update with publish_time >= expiry is strictly beyond the strike.
 * The terms are written to data/prehedge-markets.json (committed, public) so the app and anyone
 * else can audit them. The initial price is seeded from a lognormal fair value (seed only — the
 * market sets the price after the first trade).
 */
const L = require("./lib.cjs");
const { capitalPhi } = require("@pm-amm/sdk/math");

const VOL = { SOL: 0.65, BTC: 0.45, ETH: 0.6 }; // annualised, seed only

/** P(S_T < K) under zero-drift lognormal (risk-neutral approx), used to seed initialPriceBps. */
function probBelow(S, K, vol, years) {
  const sd = vol * Math.sqrt(years);
  const d2 = (Math.log(S / K) - 0.5 * sd * sd) / sd;
  return capitalPhi(-d2);
}

function fmtUtc(ts) {
  const d = new Date(ts * 1000);
  const mon = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${mon} ${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}
function fmtStrike(k) {
  return k >= 1000 ? `$${Math.round(k).toLocaleString("en-US")}` : `$${Number.isInteger(k) ? k : k.toFixed(2)}`;
}

function parseSpec(s) {
  const [asset, direction, strike, expiry, depositUsdc] = s.split(":");
  const ts = Math.floor(Date.parse(expiry.endsWith("Z") ? expiry : expiry + "Z") / 1000);
  return { asset, direction, strike: Number(strike), expiryTs: ts, depositUsdc: Number(depositUsdc || 100) };
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry-run");
  const specs = [];
  for (let i = 0; i < args.length; i++) if (args[i] === "--spec") specs.push(parseSpec(args[++i]));
  if (!specs.length) {
    console.error("usage: create-markets.cjs --spec ASSET:below|above:STRIKE:ISO_EXPIRY:DEPOSIT_USDC [--spec …] [--dry-run]");
    process.exit(1);
  }

  const kp = L.loadKeypair();
  const { conn, client } = L.signingClient(kp);
  console.log(`builder ${kp.publicKey.toBase58()}`);
  const reg = L.readRegistry();
  const prices = {};

  for (const s of specs) {
    if (!["SOL", "BTC", "ETH"].includes(s.asset)) throw new Error(`bad asset ${s.asset}`);
    if (!["below", "above"].includes(s.direction)) throw new Error(`bad direction ${s.direction}`);
    const now = Math.floor(Date.now() / 1000);
    const duration = s.expiryTs - now;
    if (duration < 300) throw new Error(`expiry must be ≥ 5 min ahead (${s.asset} ${s.strike})`);
    prices[s.asset] ??= await L.readPyth(s.asset);
    const S = prices[s.asset].price;
    const pBelow = probBelow(S, s.strike, VOL[s.asset], duration / (365 * 86400));
    const pYes = s.direction === "below" ? pBelow : 1 - pBelow;
    const initialPriceBps = Math.max(100, Math.min(9900, Math.round(pYes * 10000)));
    const name = `PRE-HEDGE: ${s.asset} ${s.direction} ${fmtStrike(s.strike)} at ${fmtUtc(s.expiryTs)} (Pyth)`;
    if (Buffer.byteLength(name) > 64) throw new Error(`name too long: ${name}`);
    const rule =
      `Resolves YES iff the Pyth ${s.asset}/USD price (push feed ${L.PYTH[s.asset].account}, mainnet-beta) at the first update ` +
      `with publish_time ≥ ${new Date(s.expiryTs * 1000).toISOString()} is strictly ${s.direction} ${fmtStrike(s.strike)}; otherwise NO. ` +
      `Resolved by the PRE-HEDGE resolver (${kp.publicKey.toBase58()}).`;
    console.log(`\n${name}\n  spot ${S.toFixed(4)} (${prices[s.asset].cluster}) → seed YES ${(pYes * 100).toFixed(1)}%, deposit ${s.depositUsdc} mUSDC`);
    if (dry) continue;

    const bal = await L.usdcBalance(conn, kp.publicKey);
    if (bal < s.depositUsdc) {
      console.log(`  mUSDC ${bal} < ${s.depositUsdc}: requesting faucet…`);
      const f = await L.faucet(conn, kp.publicKey);
      if (!f.ok) throw new Error(`faucet refused (${f.status}): ${f.error}; retry after ${f.retryAfter}s`);
    }
    const res = await client.send.createMarket({ name, durationSecs: duration, initialPriceBps, depositUsdc: s.depositUsdc });
    console.log(`  ✓ market ${res.marketPda} id ${res.marketId}\n  tx ${res.signature}`);
    reg.markets.push({
      marketPda: res.marketPda,
      marketId: String(res.marketId),
      name,
      asset: s.asset,
      direction: s.direction,
      strike: s.strike,
      inclusive: false,
      expiryTs: s.expiryTs,
      oracle: { provider: "pyth", feedId: L.PYTH[s.asset].feedId, account: L.PYTH[s.asset].account, cluster: "mainnet-beta" },
      resolutionRule: rule,
      authority: kp.publicKey.toBase58(),
      seed: { spot: S, spotPublishTime: prices[s.asset].publishTime, vol: VOL[s.asset], initialPriceBps, depositUsdc: s.depositUsdc },
      createTx: res.signature,
      createdAt: new Date().toISOString(),
      resolution: null,
    });
    L.writeRegistry(reg);
    await L.sleep(1500);
  }
  console.log("\nregistry:", require("path").relative(process.cwd(), require("path").join(__dirname, "..", "data", "prehedge-markets.json")));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
