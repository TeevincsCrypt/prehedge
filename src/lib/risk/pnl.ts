/**
 * Live (mark-to-market) P&L of hedge positions. Pure functions, unit-tested (pnl.test.ts).
 *  - value now: 1 per token if the side won, 0 if it lost, otherwise the AMM mark (probability × tokens)
 *  - cost: verified from PRE-HEDGE's confirmed transactions; unknown cost (tokens acquired elsewhere)
 *    is taken as the current value so it adds no made-up profit or loss.
 */
export interface HedgeHoldingLike {
  tokens: number;
  markValue: number;
  costBasis: number | null;
  status: "active" | "awaiting-resolution" | "won" | "lost";
}

export function hedgeValueNow(h: HedgeHoldingLike): number {
  return h.status === "won" ? h.tokens : h.status === "lost" ? 0 : h.markValue;
}

export function hedgeCostNow(h: HedgeHoldingLike): number {
  return h.costBasis ?? hedgeValueNow(h);
}

export function hedgePnlNow(hs: HedgeHoldingLike[]): number {
  return hs.reduce((s, h) => s + hedgeValueNow(h) - hedgeCostNow(h), 0);
}
