import { describe, expect, it } from "vitest";
import { isRelevant, recommend, stressPriceFor, type HedgeMarket } from "./engine";
import type { PerpPosition } from "./perp";
import type { MarketSnapshot } from "@/lib/pmamm/quote";

const now = 1_800_000_000;
const pos: PerpPosition = { id: "p", asset: "SOL", side: "long", sizeUsd: 1000, entryPrice: 72, leverage: 5, horizonDays: 7, source: "manual", createdAt: 0 };

function market(name: string, direction: "above" | "below", strike: number, yesProb: number, liqUsd = 500, days = 7): HedgeMarket {
  // Build a pool on the curve at price yesProb: u = Φ⁻¹(P), x = L(uΦ+φ−u), y = L(uΦ+φ)
  const T = days * 86_400;
  const lEff = liqUsd * 1e6 * 2.5;
  const z = inv(yesProb);
  const phi = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  const Phi = yesProb;
  const y = lEff * (z * Phi + phi);
  const x = y - z * lEff;
  const snapshot: MarketSnapshot = { lZero: lEff / Math.sqrt(T), reserveYes: x, reserveNo: y, endTs: now + T, lastAccrualTs: now, resolved: false, winningSide: 0 };
  return { pda: name, marketId: "1", name, asset: "SOL", direction, strike, inclusive: false, settlement: "at-expiry", termsSource: "prehedge", authority: "A".repeat(44), endTs: now + T, snapshot, yesPrice: yesProb, poolValueUsd: liqUsd };
}
function inv(p: number) { // Acklam-lite via bisection on erf-based CDF
  const cdf = (z: number) => 0.5 * (1 + Math.tanh(Math.sqrt(Math.PI) * Math.log(2) * z * 0.5 * 1.5976 / Math.log(2) * (1 + 0.044715 * z * z)));
  let lo = -8, hi = 8; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2;
}

describe("Smart Hedge Engine", () => {
  const markets = [
    market("SOL below $66", "below", 66, 0.2),
    market("SOL above $68", "above", 68, 0.75),
    market("SOL above $80", "above", 80, 0.1), // NO pays at 72 already → not protection-shaped? NO pays ≤80 incl. good scenario 0.6x... 
    market("SOL below $40", "below", 40, 0.01), // 44% away → borderline
  ];
  it("stress price respects liquidation", () => {
    expect(stressPriceFor(pos, 72)).toBeCloseTo(72 * 0.85, 6);
    expect(stressPriceFor({ ...pos, leverage: 10 }, 72)).toBeGreaterThan(72 * 0.85);
  });
  it("relevance: only markets that pay in the adverse tail and not in the good tail", () => {
    expect(isRelevant(pos, markets[0], 72)).toBe(true);
    expect(isRelevant(pos, markets[1], 72)).toBe(true); // NO on above 68
    expect(isRelevant(pos, markets[2], 72)).toBe(true); // NO on above 80 (already ITM)
    expect(isRelevant({ ...pos, asset: "BTC" }, markets[0], 72)).toBe(false);
  });
  it("sizes hedges with real quotes and reports coherent metrics", () => {
    const recs = recommend(pos, markets, { currentPrice: 72, now, maxSpend: 200 });
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(r.cost).toBeGreaterThan(0);
      expect(r.cost).toBeLessThanOrEqual(200 + 1e-6);
      expect(r.payout).toBeCloseTo(r.tokens, 9);
      expect(r.netIfPaid).toBeCloseTo(r.tokens - r.cost, 9);
      expect(r.maxLoss).toBe(r.cost);
      expect(r.score).toBeGreaterThanOrEqual(0);
    }
    const below66 = recs.find((r) => r.market.name === "SOL below $66")!;
    expect(below66.side).toBe("yes");
    // target: net payout ≥ 50% of the loss at the stress price
    expect(below66.coverageAtStress!).toBeGreaterThanOrEqual(0.5 - 1e-3);
    expect(below66.flags.some((f) => f.code === "gap")).toBe(true);
    const itm = recs.find((r) => r.market.name === "SOL above $80")!;
    expect(itm.side).toBe("no");
    expect(itm.flags.some((f) => f.code === "itm")).toBe(true);
  });
});
