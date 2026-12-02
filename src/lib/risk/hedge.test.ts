import { describe, expect, it } from "vitest";
import { combinedAt, protectiveSide, sidePays, type HedgeLeg } from "./hedge";
import type { PerpPosition } from "./perp";

const long: PerpPosition = { id: "a", asset: "SOL", side: "long", sizeUsd: 1000, entryPrice: 150, leverage: 5, liquidationPrice: 122, source: "manual", createdAt: 0 };
// Brief's illustrative hedge: YES on "SOL below $135", $40 premium, $120 payout.
const leg: HedgeLeg = {
  marketPda: "x", marketName: "SOL below $135", side: "yes", tokens: 120, cost: 40,
  terms: { asset: "SOL", direction: "below", strike: 135, inclusive: false }, expiryTs: 0,
};

describe("combined perp + hedge scenarios (reproduces the brief's table)", () => {
  it.each([
    [150, 0, 0, -40],
    [145, -33.33, 0, -73.33],
    [134.99, -100.07, 120, -20.07],
    [125, -166.67, 120, -86.67],
  ])("SOL at %d", (price, perp, payout, combined) => {
    const c = combinedAt([long], [leg], price);
    expect(c.perp).toBeCloseTo(perp, 1);
    expect(c.hedgePayout).toBe(payout);
    expect(c.combined).toBeCloseTo(combined, 1);
  });
  it("strict 'below' does not pay exactly at the strike", () => {
    expect(combinedAt([long], [leg], 135).hedgePayout).toBe(0);
  });
  it("basis-risk override: market resolves NO despite the drop", () => {
    const c = combinedAt([long], [leg], 125, "does-not-pay");
    expect(c.combined).toBeCloseTo(-166.67 - 40, 1);
  });
  it("protective side selection", () => {
    expect(protectiveSide("long", "below")).toBe("yes");
    expect(protectiveSide("long", "above")).toBe("no");
    expect(protectiveSide("short", "above")).toBe("yes");
    expect(protectiveSide("short", "below")).toBe("no");
  });
  it("NO on 'above K' pays at or below K", () => {
    const t = { asset: "SOL" as const, direction: "above" as const, strike: 70, inclusive: false };
    expect(sidePays(t, "no", 70)).toBe(true);
    expect(sidePays(t, "no", 70.5)).toBe(false);
  });
  it("coverage = net hedge result / perp loss", () => {
    const c = combinedAt([long], [leg], 130);
    expect(c.coverage!).toBeCloseTo((120 - 40) / 133.333, 3);
  });
});
