import { describe, expect, it } from "vitest";
import { conditionHolds, parseMarketTitle } from "./parse";

describe("parseMarketTitle on real devnet titles", () => {
  const cases: [string, ReturnType<typeof parseMarketTitle>][] = [
    ["SOL<=65.00 by 2026-12-03 08:00Z", { asset: "SOL", direction: "below", strike: 65, inclusive: true, settlement: "touch" }],
    ["TW:SOL>=84.03:2026-12-02T16:00Z", { asset: "SOL", direction: "above", strike: 84.03, inclusive: true, settlement: "at-expiry" }],
    ["AEGIS: SOL above $70 at Dec 8 21:00 UTC?", { asset: "SOL", direction: "above", strike: 70, inclusive: false, settlement: "at-expiry" }],
    ["BASIS|SOL|above|72|1796504400", { asset: "SOL", direction: "above", strike: 72, inclusive: false, settlement: "unspecified" }],
    ["Pulse: SOL <= $63.20 on Dec 3 UTC", { asset: "SOL", direction: "below", strike: 63.2, inclusive: true, settlement: "at-expiry" }],
    ["BTC above $65k by Dec 9?", { asset: "BTC", direction: "above", strike: 65000, inclusive: false, settlement: "touch" }],
    ["Will BTC close above $100,000 on Dec 4?", { asset: "BTC", direction: "above", strike: 100000, inclusive: false, settlement: "at-expiry" }],
    ["SOL < 120 USD by 2026-12-06", { asset: "SOL", direction: "below", strike: 120, inclusive: false, settlement: "touch" }],
    ["PRE-HEDGE: SOL below $66 at Dec 9 00:00 UTC (Pyth)", { asset: "SOL", direction: "below", strike: 66, inclusive: false, settlement: "at-expiry" }],
    ["Crowd Vault: SOL Holds Above $69.00 (48h Perp Liq Shield)", { asset: "SOL", direction: "above", strike: 69, inclusive: false, settlement: "unspecified" }],
  ];
  for (const [title, expected] of cases) {
    it(title, () => expect(parseMarketTitle(title)).toEqual(expected));
  }
  it("rejects non-threshold and relative markets", () => {
    expect(parseMarketTitle("Will ETH outperform SOL over the next 7 days?")).toBeNull();
    expect(parseMarketTitle("SOL $73-$76")).toBeNull();
    expect(parseMarketTitle("Will the Fed cut rates in December 2026?")).toBeNull();
    expect(parseMarketTitle("Will SOL flip ETH in market cap this week?")).toBeNull();
    expect(parseMarketTitle("SOL")).toBeNull();
  });
  it("conditionHolds respects inclusivity", () => {
    expect(conditionHolds({ direction: "below", strike: 65, inclusive: true }, 65)).toBe(true);
    expect(conditionHolds({ direction: "below", strike: 65, inclusive: false }, 65)).toBe(false);
    expect(conditionHolds({ direction: "above", strike: 70, inclusive: false }, 70.01)).toBe(true);
  });
});
