/**
 * "Tripwire" oracle markets on the PREDICT pm-AMM (mainnet-beta).
 *
 * Some live pm-AMM markets are created through a wrapper program whose on-chain build is named
 * `tripwire`. Instead of leaving the terms in the 64-byte title only, it writes a `TWWIRE01`
 * account per market holding the Pyth feed, the strike and the direction, and it makes its own
 * PDA (seed "auth") the pm-AMM market authority, so resolution goes through the program's code
 * rather than a person's wallet.
 *
 * Layout (160 bytes, reverse-engineered from live accounts and cross-checked against the market
 * titles "SOL -5% by …" / "SOL +5% by …"; the program publishes no IDL):
 *   0   [8]  tag "TWWIRE01"
 *   8   [32] pm-AMM market
 *   40  [32] Pyth PriceUpdateV2 account it reads
 *   72  [32] Pyth feed id
 *   104 i64  strike (raw)          112 i32 strike exponent
 *   116 u8   direction: 0 = below, 1 = above
 *   120 i64  created_ts           128 i64 end_ts
 *   136 i64  touch price (raw, strike exponent)  144 i64 touch time — both 0 until the price
 *            crosses the strike. Observed live on 2026-12-03: when SOL touched the −5% strike, the
 *            program wrote these fields and withdrew all pool liquidity (WithdrawLiquidity), so the
 *            market stops trading and waits for resolution. The markets settle on a TOUCH.
 *   remaining bytes are not decoded.
 *
 * Everything we derive is validated: unknown tags, feeds, directions, or a mismatch with the
 * pm-AMM market (end time, authority, the sign in the title) drop the market back to "parsed".
 */
import { PublicKey } from "@solana/web3.js";
import { PYTH_FEEDS } from "@/lib/pyth";
import type { Asset, Direction } from "./parse";

export const TRIPWIRE_PROGRAM_ID = new PublicKey("2sH4uL7rzmg9L3N6KQfVshMytQBmnip8oEnTpY7tCeUS");
export const TRIPWIRE_ACCOUNT_SIZE = 160;
export const TRIPWIRE_TAG = "TWWIRE01";
/** PDA(["auth"], tripwire) — the pm-AMM authority of every tripwire market. */
export const TRIPWIRE_AUTHORITY = PublicKey.findProgramAddressSync([Buffer.from("auth")], TRIPWIRE_PROGRAM_ID)[0];

export interface TripwireTerms {
  account: string;
  market: string;
  oracleAccount: string;
  feedId: string;
  asset: Asset;
  direction: Direction;
  strike: number;
  createdTs: number;
  endTs: number;
  /** Set once the price has crossed the strike (the YES condition has been met). */
  tripped: { price: number; ts: number } | null;
}

const FEED_TO_ASSET = new Map(Object.entries(PYTH_FEEDS).map(([asset, f]) => [f.feedId, asset as Asset]));

export function decodeTripwire(account: string, data: Uint8Array): TripwireTerms | null {
  const b = Buffer.from(data);
  if (b.length !== TRIPWIRE_ACCOUNT_SIZE || b.subarray(0, 8).toString("latin1") !== TRIPWIRE_TAG) return null;
  const feedId = b.subarray(72, 104).toString("hex");
  const asset = FEED_TO_ASSET.get(feedId);
  if (!asset) return null;
  const dir = b[116];
  if (dir !== 0 && dir !== 1) return null;
  const expo = b.readInt32LE(112);
  if (expo > 0 || expo < -12) return null;
  const strike = Number(b.readBigInt64LE(104)) * Math.pow(10, expo);
  if (!(strike > 0)) return null;
  return {
    account,
    market: new PublicKey(b.subarray(8, 40)).toBase58(),
    oracleAccount: new PublicKey(b.subarray(40, 72)).toBase58(),
    feedId,
    asset,
    direction: dir === 1 ? "above" : "below",
    strike,
    createdTs: Number(b.readBigInt64LE(120)),
    endTs: Number(b.readBigInt64LE(128)),
    tripped: (() => {
      const ts = Number(b.readBigInt64LE(144));
      const px = Number(b.readBigInt64LE(136)) * Math.pow(10, expo);
      return ts > 0 && px > 0 ? { price: px, ts } : null;
    })(),
  };
}

/**
 * Cross-check decoded terms against the pm-AMM market itself. Returns a reason when they
 * disagree (the market is then treated as an ordinary third-party market).
 */
export function tripwireMismatch(
  t: TripwireTerms,
  m: { pda: string; name: string; authority: string; endTs: number },
): string | null {
  if (t.market !== m.pda) return "market mismatch";
  if (m.authority !== TRIPWIRE_AUTHORITY.toBase58()) return "authority is not the tripwire program";
  if (t.endTs !== m.endTs) return "end time mismatch";
  const sign = m.name.match(/([+-])\s?\d+(?:\.\d+)?\s?%/)?.[1];
  if (sign && (sign === "-") !== (t.direction === "below")) return "direction disagrees with title";
  return null;
}

/** Reference price implied by a relative title ("SOL -5% …" with strike K ⇒ K / 0.95). */
export function impliedReference(t: TripwireTerms, name: string): { pct: number; reference: number } | null {
  const m = name.match(/([+-])\s?(\d+(?:\.\d+)?)\s?%/);
  if (!m) return null;
  const pct = (m[1] === "-" ? -1 : 1) * Number(m[2]);
  const reference = t.strike / (1 + pct / 100);
  return Number.isFinite(reference) && reference > 0 ? { pct, reference } : null;
}
