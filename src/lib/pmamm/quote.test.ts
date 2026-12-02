import { describe, expect, it } from "vitest";
import { estimateSwapOutput, priceFromReserves } from "@pm-amm/sdk/math";
import { amountInForOutput, marketState, minOutput, quoteSwap, type MarketSnapshot } from "./quote";

const now = 1_800_000_000;
// A fresh 50/50 market: y − x = 0 → P = 0.5. Reserves on the curve at u = 0: x = y = L·φ(0).
const L = 50_000_000 / Math.sqrt(86_400); // lZero for L_eff ≈ 50 USDC·raw at 1 day left
const lEff = L * Math.sqrt(86_400);
const r = lEff * 0.3989422804014327;
const fresh: MarketSnapshot = { lZero: L, reserveYes: r, reserveNo: r, endTs: now + 86_400, lastAccrualTs: now, resolved: false, winningSide: 0 };

describe("pm-AMM quote", () => {
  it("prices a symmetric pool at 50%", () => {
    expect(marketState(fresh, now).price).toBeCloseTo(0.5, 6);
    expect(priceFromReserves(r, r, lEff)).toBeCloseTo(0.5, 6);
  });
  it("matches the SDK reference math on the post-fee input", () => {
    const amt = 5_000_000;
    const q = quoteSwap(fresh, "usdcToYes", amt, now);
    const ref = estimateSwapOutput(r, r, lEff, amt * 0.98, "yes");
    expect(q.fee).toBe(100_000);
    expect(Math.abs(q.out - ref.output) / ref.output).toBeLessThan(1e-3);
    expect(q.priceAfter).toBeGreaterThan(0.5);
  });
  it("buying YES and buying NO are symmetric at 50%", () => {
    const a = quoteSwap(fresh, "usdcToYes", 3_000_000, now);
    const b = quoteSwap(fresh, "usdcToNo", 3_000_000, now);
    expect(Math.abs(a.out - b.out)).toBeLessThanOrEqual(2);
  });
  it("tokens received > USDC spent while price < 1 (each token pays 1)", () => {
    const q = quoteSwap(fresh, "usdcToYes", 1_000_000, now);
    expect(q.out).toBeGreaterThan(1_000_000);
    expect(q.avgPrice).toBeGreaterThan(0.5); // fee + impact
  });
  it("rescales reserves for accrual (idle market)", () => {
    const idle: MarketSnapshot = { ...fresh, lastAccrualTs: now - 43_200, endTs: now + 43_200 };
    const s = marketState(idle, now);
    expect(s.lEff).toBeLessThan(lEff);
    expect(s.x / r).toBeCloseTo(Math.sqrt(43_200) / Math.sqrt(86_400), 6);
  });
  it("refuses resolved/expired markets", () => {
    expect(() => quoteSwap({ ...fresh, resolved: true, winningSide: 1 }, "usdcToYes", 1_000_000, now)).toThrow();
    expect(() => quoteSwap(fresh, "usdcToYes", 1_000_000, now + 90_000)).toThrow();
  });
  it("minOutput applies slippage", () => {
    expect(minOutput({ out: 1_000_000 }, 100)).toBe(990_000);
  });
  it("sell-back returns less than bought (fees both ways)", () => {
    const buy = quoteSwap(fresh, "usdcToYes", 2_000_000, now);
    const sell = quoteSwap(fresh, "yesToUsdc", buy.out, now);
    expect(sell.out).toBeLessThan(2_000_000);
  });
  it("amountInForOutput inverts the quote", () => {
    const a = amountInForOutput(fresh, "usdcToYes", 4_000_000, 100_000_000, now)!;
    expect(quoteSwap(fresh, "usdcToYes", a, now).out).toBeGreaterThanOrEqual(4_000_000);
    expect(quoteSwap(fresh, "usdcToYes", a - 2, now).out).toBeLessThan(4_000_000);
  });
});
