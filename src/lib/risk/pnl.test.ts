import { describe, expect, it } from "vitest";
import { hedgeCostNow, hedgePnlNow, hedgeValueNow } from "./pnl";

describe("live hedge P&L", () => {
  const base = { tokens: 100, markValue: 30, costBasis: 25 };
  it("values active hedges at the AMM mark", () => {
    expect(hedgeValueNow({ ...base, status: "active" })).toBe(30);
    expect(hedgePnlNow([{ ...base, status: "active" }])).toBe(5);
  });
  it("won pays 1 per token, lost is worth 0", () => {
    expect(hedgePnlNow([{ ...base, status: "won" }])).toBe(75);
    expect(hedgePnlNow([{ ...base, status: "lost" }])).toBe(-25);
  });
  it("unknown cost adds no invented profit or loss", () => {
    expect(hedgeCostNow({ ...base, costBasis: null, status: "active" })).toBe(30);
    expect(hedgePnlNow([{ ...base, costBasis: null, status: "active" }])).toBe(0);
  });
  it("combines positions", () => {
    expect(hedgePnlNow([{ ...base, status: "active" }, { ...base, status: "lost" }])).toBe(-20);
  });
});
