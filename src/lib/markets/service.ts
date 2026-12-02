import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, poolValue } from "@pm-amm/sdk/math";
import { COLLATERAL_MINT, MARKET_ACCOUNT_SIZE, PM_AMM_PROGRAM_ID, PUBLIC_RPC, CLUSTER, MAINNET_READ_RPC } from "@/lib/config";
import { marketState, type MarketSnapshot } from "@/lib/pmamm/quote";
import { parseMarketTitle } from "./parse";
import { registryByPda } from "./registry";
import type { MarketDTO, MarketsResponse } from "./types";
import { readPythPrices } from "@/lib/pyth";

const RPC = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC[CLUSTER];

let cache: { at: number; data: MarketsResponse } | null = null;
let inflight: Promise<MarketsResponse> | null = null;
const TTL_MS = 15_000;

function decodeName(bytes: number[]): string {
  return Buffer.from(bytes).toString("utf8").replace(/\0+$/g, "").replace(/\0/g, "").trim();
}

async function load(): Promise<MarketsResponse> {
  const conn = new Connection(RPC, "confirmed");
  const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, COLLATERAL_MINT);
  const all = await client.fetchAllMarkets(MARKET_ACCOUNT_SIZE);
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
    const parsed = reg
      ? { asset: reg.asset, direction: reg.direction, strike: reg.strike, inclusive: reg.inclusive, settlement: "at-expiry" as const }
      : live
        ? parseMarketTitle(name)
        : null;
    if (!reg && !parsed) continue;
    if (!Number.isFinite(snapshot.lZero) || snapshot.lZero <= 0) continue;

    const st = marketState(snapshot, now);
    if (!Number.isFinite(st.price)) continue;
    const pv = st.lEff > 0 && !st.resolved ? poolValue(st.price, st.lEff) / 1e6 : 0;

    markets.push({
      pda,
      marketId: a.marketId.toString(),
      name,
      authority: a.authority.toBase58(),
      yesMint: a.yesMint.toBase58(),
      noMint: a.noMint.toBase58(),
      endTs: snapshot.endTs,
      startTs: a.startTs.toNumber(),
      snapshot,
      yesPrice: st.price,
      poolValueUsd: pv,
      terms: parsed,
      termsSource: reg ? "prehedge" : "parsed",
      resolutionRule: reg?.resolutionRule,
      registry: reg
        ? { oracleAccount: reg.oracle.account, createTx: reg.createTx, resolution: reg.resolution }
        : undefined,
    });
  }

  const prices = await readPythPrices([
    { conn: new Connection(RPC, "confirmed"), cluster: "devnet" },
    { conn: new Connection(MAINNET_READ_RPC, "confirmed"), cluster: "mainnet-beta" },
  ]).catch(() => ({}));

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
