/**
 * Pyth prices read directly from Pyth's on-chain push-oracle accounts (PriceUpdateV2).
 *
 * Why on-chain and not Hermes: the public Hermes HTTP API now requires an API key, while the
 * sponsored push-feed accounts are readable by anyone through Solana RPC, are the same
 * accounts on-chain programs consume, and give an auditable record for market resolution.
 *
 * Account = PDA(["shard u16 LE = 0", feed_id], pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT)
 * Verified addresses (identical on devnet and mainnet-beta):
 *   SOL/USD 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE
 *   BTC/USD 4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo
 *   ETH/USD 42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC
 *
 * Sponsored feeds update on deviation/heartbeat, so a feed can be minutes or hours old on one
 * cluster and fresh on the other. We read both and keep the freshest; staleness is surfaced.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { Asset } from "@/lib/markets/parse";

export const PYTH_FEEDS: Record<Asset, { feedId: string; account: string; symbol: string }> = {
  SOL: { feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", account: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE", symbol: "Crypto.SOL/USD" },
  BTC: { feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", account: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo", symbol: "Crypto.BTC/USD" },
  ETH: { feedId: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace", account: "42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC", symbol: "Crypto.ETH/USD" },
};

/** Price older than this is flagged as stale in the UI. */
export const STALE_AFTER_SECS = 15 * 60;

export interface PythPrice {
  asset: Asset;
  price: number;
  conf: number;
  publishTime: number;
  cluster: "devnet" | "mainnet-beta";
  account: string;
  feedId: string;
  /** "pyth" push-feed account, or Jupiter's Doves oracle (used when fresher; mainnet) */
  source?: "pyth" | "jupiter";
}

/** Decode a PriceUpdateV2 account. Returns null if the data does not look like one. */
export function decodePriceUpdateV2(data: Uint8Array): Omit<PythPrice, "asset" | "cluster" | "account"> | null {
  const buf = Buffer.from(data);
  if (buf.length < 8 + 32 + 1 + 32 + 8 + 8 + 4 + 8) return null;
  let o = 8 + 32; // discriminator + write_authority
  const variant = buf[o];
  o += variant === 0 ? 2 : 1; // VerificationLevel::Partial{num_signatures: u8} | Full
  const feedId = buf.subarray(o, o + 32).toString("hex");
  o += 32;
  const price = buf.readBigInt64LE(o);
  o += 8;
  const conf = buf.readBigUInt64LE(o);
  o += 8;
  const expo = buf.readInt32LE(o);
  o += 4;
  const publishTime = Number(buf.readBigInt64LE(o));
  const scale = Math.pow(10, expo);
  return { feedId, price: Number(price) * scale, conf: Number(conf) * scale, publishTime };
}

export async function readPythPrices(
  conns: { conn: Connection; cluster: "devnet" | "mainnet-beta" }[],
  assets: Asset[] = ["SOL", "BTC", "ETH"],
): Promise<Partial<Record<Asset, PythPrice>>> {
  const keys = assets.map((a) => new PublicKey(PYTH_FEEDS[a].account));
  const results = await Promise.allSettled(conns.map(({ conn }) => conn.getMultipleAccountsInfo(keys)));
  const best: Partial<Record<Asset, PythPrice>> = {};
  results.forEach((r, ci) => {
    if (r.status !== "fulfilled") return;
    r.value.forEach((info, ai) => {
      if (!info) return;
      const d = decodePriceUpdateV2(info.data);
      const asset = assets[ai];
      if (!d || d.feedId !== PYTH_FEEDS[asset].feedId) return; // never trust a mismatched feed
      const cand: PythPrice = { asset, ...d, cluster: conns[ci].cluster, account: PYTH_FEEDS[asset].account, source: "pyth" };
      if (!best[asset] || cand.publishTime > best[asset]!.publishTime) best[asset] = cand;
    });
  });
  return best;
}

export function priceAgeSecs(p: Pick<PythPrice, "publishTime">, now = Date.now() / 1000): number {
  return Math.max(0, Math.round(now - p.publishTime));
}
