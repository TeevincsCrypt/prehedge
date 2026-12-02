#!/usr/bin/env node
/**
 * PRE-HEDGE resolver: settles PRE-HEDGE markets from Pyth, per their published rule.
 *
 *   node scripts/resolve-markets.cjs            # one pass: resolve every expired, unresolved market
 *   node scripts/resolve-markets.cjs --watch    # keeper: poll every 2 s, capture the first Pyth
 *                                                 update with publish_time >= expiry, then resolve
 *
 * Rule (also stored per market in data/prehedge-markets.json):
 *   YES iff the Pyth <ASSET>/USD price at the first update with publish_time >= expiry is strictly
 *   beyond the strike in the market's direction; otherwise NO.
 *
 * The push-feed account only holds the latest update, so the observation must be taken close
 * to expiry (run --watch). Every observation is written to the registry with its publish_time
 * and how late it was observed, so the settlement is auditable. `resolve_market` is
 * authority-only on the pm-AMM, so this must run with the builder keypair that created the market.
 */
const L = require("./lib.cjs");

const MAX_LATE_SECS = 120; // refuse to auto-resolve on an observation this far past expiry

async function pass(client, reg) {
  const now = Math.floor(Date.now() / 1000);
  let changed = false;
  for (const m of reg.markets) {
    if (m.resolution || m.expiryTs > now) continue;
    const onchain = await client.fetchMarket(new L.PublicKey(m.marketPda));
    if (onchain?.resolved) {
      console.log(`${m.name}: already resolved on-chain (winningSide=${onchain.winningSide})`);
      continue;
    }
    const p = await L.readPyth(m.asset);
    if (p.publishTime < m.expiryTs) {
      console.log(`${m.name}: waiting for a Pyth update at/after expiry (latest ${new Date(p.publishTime * 1000).toISOString()})`);
      continue;
    }
    const late = p.publishTime - m.expiryTs;
    if (late > MAX_LATE_SECS && !process.argv.includes("--accept-late")) {
      console.log(`${m.name}: first observed update is ${late}s after expiry — not auto-resolving. Re-run with --accept-late after manual review.`);
      continue;
    }
    const yes = m.direction === "below" ? p.price < m.strike : p.price > m.strike;
    const outcome = yes ? "yes" : "no";
    console.log(`${m.name}\n  Pyth ${m.asset}/USD ${p.price} @ ${new Date(p.publishTime * 1000).toISOString()} (${p.cluster}, +${late}s) → ${outcome.toUpperCase()}`);
    const sig = await client.send.resolveMarket(new L.PublicKey(m.marketPda), outcome);
    console.log(`  ✓ resolved, tx ${sig}`);
    m.resolution = {
      outcome,
      settlePrice: p.price,
      conf: p.conf,
      publishTime: p.publishTime,
      priceCluster: p.cluster,
      observedLateBySecs: late,
      observedAt: new Date().toISOString(),
      resolveTx: sig,
    };
    changed = true;
  }
  if (changed) L.writeRegistry(reg);
  return changed;
}

async function main() {
  const kp = L.loadKeypair();
  const { client } = L.signingClient(kp);
  console.log(`resolver ${kp.publicKey.toBase58()}`);
  if (!process.argv.includes("--watch")) {
    await pass(client, L.readRegistry());
    return;
  }
  for (;;) {
    const reg = L.readRegistry();
    const pending = reg.markets.filter((m) => !m.resolution);
    if (!pending.length) {
      console.log("nothing left to resolve");
      return;
    }
    const next = Math.min(...pending.map((m) => m.expiryTs));
    const wait = next - Math.floor(Date.now() / 1000);
    if (wait > 30) {
      process.stdout.write(`next expiry in ${wait}s\r`);
      await L.sleep(Math.min(wait - 20, 60) * 1000);
      continue;
    }
    try {
      await pass(client, reg);
    } catch (e) {
      console.error("pass failed:", e.message);
    }
    await L.sleep(2000);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
