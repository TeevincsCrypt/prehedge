import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, poolValue } from "@pm-amm/sdk/math";
import { COLLATERAL_MINT, MARKET_ACCOUNT_SIZE, PM_AMM_PROGRAM_ID, PUBLIC_RPC, CLUSTER, MAINNET_READ_RPC } from "@/lib/config";
import { marketState, type MarketSnapshot } from "@/lib/pmamm/quote";
import { detectSettlement, parseMarketTitle, type ParsedTerms } from "./parse";
import { registryByPda } from "./registry";
import { decodeTripwire, impliedReference, tripwireMismatch, TRIPWIRE_ACCOUNT_SIZE, TRIPWIRE_PROGRAM_ID, type TripwireTerms } from "./tripwire";
import type { MarketDTO, MarketsResponse } from "./types";
import { readPythPrices, PYTH_FEEDS, type PythPrice } from "@/lib/pyth";
import { DOVES_FEED_IDS, JUP_CUSTODIES, decodeDovesAg } from "@/lib/perps/jupiter";
import type { Asset } from "./parse";

/**
 * Pyth's mainnet push feeds for BTC/ETH can lag by hours (they update on deviation/heartbeat).
 * Jupiter's Doves oracle accounts (what Jupiter Perps executes at) update every second, so on
 * mainnet we use whichever is fresher and label the source.
 */
async function withJupiterOracle(conn: Connection, prices: Partial<Record<Asset, PythPrice>>): Promise<Partial<Record<Asset, PythPrice>>> {
  const assets: Asset[] = ["SOL", "BTC", "ETH"];
  const infos = await conn.getMultipleAccountsInfo(assets.map((a) => JUP_CUSTODIES[a].dovesAg)).catch(() => null);
  if (!infos) return prices;
  const out = { ...prices };
  assets.forEach((a, i) => {
    const d = infos[i] ? decodeDovesAg(infos[i]!.data, DOVES_FEED_IDS[a]) : null;
    if (!d || (out[a] && out[a]!.publishTime >= d.publishTime)) return;
    out[a] = { asset: a, price: d.price, conf: 0, publishTime: d.publishTime, cluster: "mainnet-beta", account: JUP_CUSTODIES[a].dovesAg.toBase58(), feedId: PYTH_FEEDS[a].feedId, source: "jupiter" };
  });
  return out;
}

const RPC = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC[CLUSTER];

let cache: { at: number; data: MarketsResponse } | null = null;
let inflight: Promise<MarketsResponse> | null = null;
const TTL_MS = 15_000;

function decodeName(bytes: number[]): string {
  return Buffer.from(bytes).toString("utf8").replace(/\0+$/g, "").replace(/\0/g, "").trim();
}

/** Tripwire oracle terms keyed by pm-AMM market. Missing program / RPC error => empty (markets fall back to parsing). */
async function loadTripwire(conn: Connection): Promise<Map<string, TripwireTerms>> {
  const out = new Map<string, TripwireTerms>();
  try {
    const accs = await conn.getProgramAccounts(TRIPWIRE_PROGRAM_ID, { filters: [{ dataSize: TRIPWIRE_ACCOUNT_SIZE }] });
    for (const { pubkey, account } of accs) {
      const t = decodeTripwire(pubkey.toBase58(), account.data);
      if (t) out.set(t.market, t);
    }
  } catch {
    /* treat as no tripwire markets */
  }
  return out;
}

function fmtUsd(n: number): string {
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 1000 ? 4 : 0 })}`;
}

async function load(): Promise<MarketsResponse> {
  const conn = new Connection(RPC, "confirmed");
  const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, COLLATERAL_MINT);
  const [all, tripwire] = await Promise.all([client.fetchAllMarkets(MARKET_ACCOUNT_SIZE), loadTripwire(conn)]);
  const now = Math.floor(Date.now() / 1000);
  const markets: MarketDTO[] = [];
  let liveCount = 0;

  for (const { publicKey, account: a } of all) {
    const pda = publicKey.toBase58();
    const reg = registryByPda.get(pda);
    const snapshot: MarketSnapshot = {
      lZero: i80f48ToNumber(a.lZero),
      reserveYes: i80f48ToNumber(a.reserveYes),
      reserveNo: i80f48ToNumber(a.reserveNo),
      endTs: a.endTs.toNumber(),
      lastAccrualTs: a.lastAccrualTs.toNumber(),
      resolved: a.resolved,
      winningSide: a.winningSide,
    };
    const live = !a.resolved && snapshot.endTs > now;
    if (live) liveCount++;
    // Keep: every PRE-HEDGE market (any state), and live markets with parseable price terms.
    const name = decodeName(a.name as unknown as number[]);
    const authority = a.authority.toBase58();
    const tw = tripwire.get(pda);
    const twOk = tw && !tripwireMismatch(tw, { pda, name, authority, endTs: snapshot.endTs }) ? tw : null;
    const termsSource: MarketDTO["termsSource"] = reg ? "prehedge" : twOk ? "oracle" : "parsed";
    let parsed: ParsedTerms | null = null;
    let resolutionRule = reg?.resolutionRule;
    if (reg) {
      parsed = { asset: reg.asset, direction: reg.direction, strike: reg.strike, inclusive: reg.inclusive, settlement: "at-expiry" };
    } else if (twOk) {
      parsed = { asset: twOk.asset, direction: twOk.direction, strike: twOk.strike, inclusive: false, settlement: "touch" };
      const ref = impliedReference(twOk, name);
      resolutionRule =
        `Terms stored on-chain by the tripwire program: YES if Pyth ${twOk.asset}/USD touches ${twOk.direction === "below" ? "at or below" : "at or above"} ${fmtUsd(twOk.strike)}` +
        (ref ? ` (${ref.pct > 0 ? "+" : ""}${ref.pct}% from ${fmtUsd(ref.reference)} at market open)` : "") +
        ` at any time before the deadline. When it does, the program records the touch on-chain and withdraws the pool's liquidity; the market then awaits resolution. ` +
        `The market authority is the program's own PDA, so resolution goes through the program's code, not a person's wallet (the program is upgradeable by its deployer).` +
        (twOk.tripped ? ` Touched at ${fmtUsd(twOk.tripped.price)} on ${new Date(twOk.tripped.ts * 1000).toUTCString()}.` : "");
    } else if (live) {
      parsed = parseMarketTitle(name);
    }
    if (!parsed) continue;
    const tripped = twOk?.tripped ?? null;
    const hasPool = Number.isFinite(snapshot.lZero) && snapshot.lZero > 0;
    // A touched tripwire market has no pool any more but its tokens still matter to holders: keep it,
    // untradeable, with YES marked at 1 (its condition has been met; payout needs the resolution).
    if (!hasPool && !tripped) continue;
    let yesPrice = 1;
    let pv = 0;
    if (hasPool) {
      const st = marketState(snapshot, now);
      if (!Number.isFinite(st.price)) continue;
      yesPrice = st.price;
      pv = st.lEff > 0 && !st.resolved ? poolValue(st.price, st.lEff) / 1e6 : 0;
    }

    markets.push({
      pda,
      marketId: a.marketId.toString(),
      name,
      authority,
      yesMint: a.yesMint.toBase58(),
      noMint: a.noMint.toBase58(),
      endTs: snapshot.endTs,
      startTs: a.startTs.toNumber(),
      snapshot,
      yesPrice,
      poolValueUsd: pv,
      tradable: hasPool && !snapshot.resolved && !tripped,
      tripped: tripped ?? undefined,
      terms: parsed,
      termsSource,
      resolutionRule,
      oracle: twOk ? { program: TRIPWIRE_PROGRAM_ID.toBase58(), termsAccount: twOk.account, priceAccount: twOk.oracleAccount, feedId: twOk.feedId } : undefined,
      registry: reg
        ? { oracleAccount: reg.oracle.account, createTx: reg.createTx, resolution: reg.resolution }
        : undefined,
    });
  }

  const prices = await readPythPrices(
    CLUSTER === "mainnet-beta"
      ? [{ conn, cluster: "mainnet-beta" }]
      : [
          { conn, cluster: "devnet" },
          { conn: new Connection(MAINNET_READ_RPC, "confirmed"), cluster: "mainnet-beta" },
        ],
  )
    .then((p) => (CLUSTER === "mainnet-beta" ? withJupiterOracle(conn, p) : p))
    .catch(() => ({}));

  return {
    fetchedAt: now,
    cluster: CLUSTER,
    programId: PM_AMM_PROGRAM_ID.toBase58(),
    totalMarkets: all.length,
    liveMarkets: liveCount,
    markets,
    prices,
  };
}

export async function getMarkets(force = false): Promise<MarketsResponse> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.data;
  if (inflight) return inflight;
  inflight = load()
    .then((data) => {
      cache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  try {
    return await inflight;
  } catch (e) {
    // Serve the last good snapshot (flagged by its fetchedAt) rather than nothing.
    if (cache) return cache.data;
    throw e;
  }
}

export function isPublicKey(s: string): boolean {
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}
