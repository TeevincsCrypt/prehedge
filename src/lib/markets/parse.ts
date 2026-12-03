/**
 * Parse price-threshold terms out of pm-AMM market titles.
 *
 * pm-AMM markets carry only a 64-byte name on-chain; resolution is decided by the
 * market's authority. Third-party markets therefore get *parsed* terms, which PRE-HEDGE
 * labels as such and never presents as verified. Markets created by PRE-HEDGE itself
 * carry explicit, published terms in the registry (see registry.ts).
 *
 * Real examples seen on devnet:
 *   "SOL<=65.00 by 2026-12-03 08:00Z"       "AEGIS: SOL above $70 at Dec 8 21:00 UTC?"
 *   "TW:SOL>=84.03:2026-12-02T16:00Z"       "BASIS|SOL|above|72|1796504400"
 *   "Pulse: SOL <= $63.20 on Dec 3 UTC"     "BTC above $65k by Dec 9?"
 */

export type Asset = "SOL" | "BTC" | "ETH";
export const ASSETS: Asset[] = ["SOL", "BTC", "ETH"];

export type Direction = "above" | "below";

/**
 * at-expiry  – the title references a close / a fixed time ("at", "on", "close", "@").
 * touch      – the title suggests the level only has to be hit during the window ("by", "before", "pass", "in 24h").
 * unspecified – nothing in the title says which.
 */
export type Settlement = "at-expiry" | "touch" | "unspecified";

export interface ParsedTerms {
  asset: Asset;
  direction: Direction;
  strike: number;
  inclusive: boolean;
  settlement: Settlement;
}

const ASSET_RX: Record<Asset, RegExp> = {
  SOL: /\b(SOL|Solana)\b/i,
  BTC: /\b(BTC|Bitcoin)\b/i,
  ETH: /\b(ETH|Ether|Ethereum)\b/i,
};

// number with optional $, thousands separators, decimals, and k/m suffix
const NUM = String.raw`\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*([kKmM])?(?![\d.])`;

const ABOVE_WORDS = String.raw`>=|≥|>|above|over|exceeds?|tops?|pass(?:es)?|hits?|reach(?:es)?|holds?\s+above|closes?\s+above|stays?\s+above|at\s+least`;
const BELOW_WORDS = String.raw`<=|≤|<|below|under|beneath|falls?\s+below|drops?\s+below|dips?\s+below|closes?\s+below|stays?\s+below|at\s+most`;

const ABOVE_RX = new RegExp(String.raw`(?:^|[\s:|(])(?:${ABOVE_WORDS})\s*[:|]?\s*${NUM}`, "i");
const BELOW_RX = new RegExp(String.raw`(?:^|[\s:|(])(?:${BELOW_WORDS})\s*[:|]?\s*${NUM}`, "i");
// compact forms: "SOL<=65.00", "TW:SOL>=84.03", "SOL>72.4@..."
const COMPACT_RX = /\b(SOL|BTC|ETH)\s*(>=|<=|≥|≤|>|<)\s*\$?\s*(\d+(?:\.\d+)?)\s*([kK])?/i;
// pipe-delimited: "BASIS|SOL|above|72|1796504400"
const PIPE_RX = /\b(SOL|BTC|ETH)\|(above|below)\|(\d+(?:\.\d+)?)/i;
const RANGE_RX = /\$?\d[\d,.]*\s*[kK]?\s*[-–]\s*\$?\d[\d,.]*/;
const RELATIVE_RX = /(outperform|flip|vs\.?|versus|dominance|ratio|market cap|mcap|tvl|gas|fees|etf|dividend|%)/i;

function toNumber(raw: string, suffix?: string): number {
  const n = Number(raw.replace(/,/g, ""));
  if (!suffix) return n;
  return suffix.toLowerCase() === "k" ? n * 1_000 : n * 1_000_000;
}

export function detectSettlement(title: string): Settlement {
  const t = title.toLowerCase();
  if (/\b(by|before|pass|touch|hit|reach|trade above|trade below|in \d+\s*(h|hr|hrs|hours|d|days)|this week|within)\b/.test(t)) {
    // "closes above ... by" is still a close
    if (/\bclose|closes|closing\b/.test(t)) return "at-expiry";
    return "touch";
  }
  if (/\b(close|closes|closing|at|on|settle|settlement|expiry)\b/.test(t) || /@|\d{4}-\d{2}-\d{2}t\d{2}/i.test(t))
    return "at-expiry";
  return "unspecified";
}

export function parseMarketTitle(title: string): ParsedTerms | null {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) return null;

  const assets = ASSETS.filter((a) => ASSET_RX[a].test(clean));
  if (assets.length !== 1) return null; // relative / multi-asset markets are not simple hedges
  const asset = assets[0];
  if (RELATIVE_RX.test(clean)) return null;

  let direction: Direction | null = null;
  let strike: number | null = null;
  let inclusive = false;

  const pipe = clean.match(PIPE_RX);
  const compact = clean.match(COMPACT_RX);
  if (pipe) {
    direction = pipe[2].toLowerCase() as Direction;
    strike = Number(pipe[3]);
  } else if (compact) {
    const op = compact[2];
    direction = op.includes(">") || op === "≥" ? "above" : "below";
    inclusive = op.includes("=") || op === "≥" || op === "≤";
    strike = toNumber(compact[3], compact[4]);
  } else {
    if (RANGE_RX.test(clean)) return null; // "SOL $73-$76" bucket markets
    const a = clean.match(ABOVE_RX);
    const b = clean.match(BELOW_RX);
    if (a && b) return null; // ambiguous
    const m = a ?? b;
    if (!m) return null;
    direction = a ? "above" : "below";
    strike = toNumber(m[1], m[2]);
    inclusive = /(>=|<=|≥|≤|at least|at most)/i.test(m[0]);
  }

  if (!direction || strike === null || !Number.isFinite(strike) || strike <= 0) return null;
  return { asset, direction, strike, inclusive, settlement: detectSettlement(clean) };
}

/**
 * Does the condition "asset price at expiry is `direction` strike" hold for `price`?
 * Used for payoff modelling only — real resolution is whatever the market authority decides.
 */
export function conditionHolds(t: Pick<ParsedTerms, "direction" | "strike" | "inclusive">, price: number): boolean {
  if (t.direction === "above") return t.inclusive ? price >= t.strike : price > t.strike;
  return t.inclusive ? price <= t.strike : price < t.strike;
}
