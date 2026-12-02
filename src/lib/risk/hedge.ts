/**
 * Outcome-token hedge payoffs and combined (perp + hedge) scenario maths.
 *
 * A pm-AMM outcome token pays exactly 1 unit of collateral (mUSDC/USDC) if its side wins
 * at resolution, otherwise 0 (claim_winnings: "pay winning side at 1 USDC each").
 * So a hedge leg is a DIGITAL option: flat payout once the condition is met.
 */
import { conditionHolds, type Asset, type Direction } from "@/lib/markets/parse";
import { perpPnl, type PerpPosition, type Side as PerpSide } from "./perp";

export type OutcomeSide = "yes" | "no";

export interface HedgeTerms {
  asset: Asset;
  direction: Direction;
  strike: number;
  inclusive: boolean;
}

export interface HedgeLeg {
  marketPda: string;
  marketName: string;
  side: OutcomeSide;
  /** Outcome tokens held (human units, 1 token pays 1 USDC if it wins). */
  tokens: number;
  /** Collateral spent acquiring them (human units, fees included). 0 if unknown. */
  cost: number;
  terms: HedgeTerms;
  expiryTs: number;
}

/** Does `side` of a market with `terms` pay out if the asset settles at `price`? */
export function sidePays(terms: HedgeTerms, side: OutcomeSide, price: number): boolean {
  const yes = conditionHolds(terms, price);
  return side === "yes" ? yes : !yes;
}

/** The side of a market that pays when the position is hurt. */
export function protectiveSide(positionSide: PerpSide, marketDirection: Direction): OutcomeSide {
  // Long is hurt by falling prices: buy YES on "below K", or NO on "above K".
  // Short is hurt by rising prices: buy YES on "above K", or NO on "below K".
  if (positionSide === "long") return marketDirection === "below" ? "yes" : "no";
  return marketDirection === "above" ? "yes" : "no";
}

export function legPayout(leg: HedgeLeg, settlePrice: number): number {
  return sidePays(leg.terms, leg.side, settlePrice) ? leg.tokens : 0;
}

export interface CombinedPoint {
  price: number;
  perp: number;
  hedgePayout: number;
  hedgeCost: number;
  /** perp + hedgePayout − hedgeCost */
  combined: number;
  /** Share of the perp loss offset by the NET hedge result (null when the perp is not losing). */
  coverage: number | null;
}

/**
 * Combined P&L at a settlement price. Legs are filtered to the positions' asset by the caller.
 * `forceOutcome` lets the simulator show basis risk: "what if the market resolves the other way".
 */
export function combinedAt(
  positions: PerpPosition[],
  legs: HedgeLeg[],
  price: number,
  forceOutcome?: "pays" | "does-not-pay",
): CombinedPoint {
  const perp = positions.reduce((s, p) => s + perpPnl(p, price), 0);
  const hedgePayout = legs.reduce((s, l) => {
    if (forceOutcome === "pays") return s + l.tokens;
    if (forceOutcome === "does-not-pay") return s;
    return s + legPayout(l, price);
  }, 0);
  const hedgeCost = legs.reduce((s, l) => s + l.cost, 0);
  const combined = perp + hedgePayout - hedgeCost;
  const coverage = perp < 0 ? (hedgePayout - hedgeCost) / -perp : null;
  return { price, perp, hedgePayout, hedgeCost, combined, coverage };
}

/** Price grid around `center`, from −range to +range (fractions), always including the strikes. */
export function priceGrid(center: number, range = 0.35, steps = 120, extra: number[] = []): number[] {
  const lo = center * (1 - range);
  const hi = center * (1 + range);
  const pts = new Set<number>();
  for (let i = 0; i <= steps; i++) pts.add(lo + ((hi - lo) * i) / steps);
  for (const e of extra) {
    if (e > lo && e < hi) {
      // put points just either side of each strike so the step is drawn vertically
      pts.add(e * (1 - 1e-6));
      pts.add(e * (1 + 1e-6));
    }
  }
  return [...pts].sort((a, b) => a - b);
}
