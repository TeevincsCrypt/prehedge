import { describe, expect, it } from "vitest";
import {
  adverseScenarios,
  collateral,
  distanceToLiquidation,
  estimateLiquidationPrice,
  perpPnl,
  rawPnl,
  validatePosition,
  type PerpPosition,
} from "./perp";

const long: PerpPosition = { id: "a", asset: "SOL", side: "long", sizeUsd: 1000, entryPrice: 150, leverage: 5, source: "manual", createdAt: 0 };
const short: PerpPosition = { ...long, id: "b", side: "short" };

describe("perp P&L (independent hand-computed cases)", () => {
  it("collateral = notional / leverage", () => {
    expect(collateral(long)).toBe(200);
  });
  it("long P&L is linear on notional, not multiplied by leverage", () => {
    // brief's table: $1,000 long from $150 → $145 = −$33.33, → $135 = −$100
    expect(rawPnl(long, 145)).toBeCloseTo(-33.333, 3);
    expect(rawPnl(long, 135)).toBeCloseTo(-100, 6);
    expect(rawPnl(long, 165)).toBeCloseTo(100, 6);
  });
  it("short P&L mirrors long", () => {
    expect(rawPnl(short, 135)).toBeCloseTo(100, 6);
    expect(rawPnl(short, 165)).toBeCloseTo(-100, 6);
  });
  it("estimated liquidation price (isolated, 0.5% MMR)", () => {
    // long: 150·(1−1/5)/(1−0.005) = 120.603…
    expect(estimateLiquidationPrice(long)!).toBeCloseTo(120.603, 2);
    // short: 150·(1+1/5)/(1+0.005) = 179.104…
    expect(estimateLiquidationPrice(short)!).toBeCloseTo(179.104, 2);
    expect(estimateLiquidationPrice({ side: "long", entryPrice: 100, leverage: 1 })).toBeNull();
  });
  it("loss is capped at collateral after liquidation", () => {
    expect(perpPnl(long, 125)).toBeCloseTo(-166.667, 2); // above liq (120.6) → linear
    expect(perpPnl(long, 120)).toBe(-200); // liquidated
    expect(perpPnl(long, 50)).toBe(-200);
  });
  it("uses a user-supplied liquidation price when given", () => {
    const p = { ...long, liquidationPrice: 122 };
    expect(perpPnl(p, 122)).toBe(-200);
    expect(perpPnl(p, 123)).toBeCloseTo(-180, 6);
  });
  it("stop-loss fills at the stop price (no gap)", () => {
    const p = { ...long, stopLoss: 140 };
    expect(perpPnl(p, 130)).toBeCloseTo(rawPnl(long, 140), 6);
    expect(perpPnl(p, 145)).toBeCloseTo(rawPnl(long, 145), 6);
  });
  it("distance to liquidation", () => {
    expect(distanceToLiquidation(long, 150)!).toBeCloseTo((150 - 120.603) / 150, 3);
  });
  it("adverse scenarios move against the position", () => {
    const rows = adverseScenarios(long, 150, [0.1]);
    expect(rows[0].price).toBeCloseTo(135, 6);
    expect(rows[0].pnl).toBeCloseTo(-100, 6);
    expect(rows[0].roe).toBeCloseTo(-0.5, 6);
    expect(adverseScenarios(short, 150, [0.1])[0].price).toBeCloseTo(165, 6);
  });
  it("validation", () => {
    expect(validatePosition(long)).toEqual([]);
    expect(validatePosition({ ...long, liquidationPrice: 160 })).toContain("A long's liquidation price must be below entry.");
    expect(validatePosition({ ...long, leverage: 0 }).length).toBeGreaterThan(0);
    expect(validatePosition({ ...long, sizeUsd: -1 }).length).toBeGreaterThan(0);
  });
});
