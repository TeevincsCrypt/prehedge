/**
 * Exact pm-AMM swap quotes.
 *
 * Ported from the official PREDICT helper
 * https://predict-pm-amm.dev/helpers/pm-amm-helpers.ts (MIT), adapted to work on a
 * plain-number market snapshot so it can run on the server, in the browser and in tests.
 *
 * Why this matters: on-chain reserves are stored as of `lastAccrualTs`, and every swap
 * accrues first (liquidity decays as L_eff = L0 * sqrt(T - t)). Quoting stored reserves
 * against today's L_eff over-promises output and the swap fails with SlippageExceeded
 * (6007). `marketState` rescales reserves to `now` the way the program does, and
 * `quoteSwap` reproduces the program's swap math, 2% fee included.
 *
 * All amounts are RAW 6-decimal units (1_000_000 = 1 mUSDC or 1 outcome token).
 */
import { capitalPhi, phi } from "@pm-amm/sdk/math";

export const FEE_BPS = 200; // 2% on the USDC leg; YES<->NO is free
const Z_CLAMP = 5.9; // the program clamps the sell-side z to ±5.9

export type SwapDirection = "usdcToYes" | "usdcToNo" | "yesToUsdc" | "noToUsdc" | "yesToNo" | "noToYes";

/** Numeric view of a Market account (Q.48 fixed-point fields already converted). */
export interface MarketSnapshot {
  lZero: number;
  /** Stored YES reserve, raw units, as of lastAccrualTs. */
  reserveYes: number;
  /** Stored NO reserve, raw units, as of lastAccrualTs. */
  reserveNo: number;
  endTs: number;
  lastAccrualTs: number;
  resolved: boolean;
  /** 0 = unresolved, 1 = YES, 2 = NO */
  winningSide: number;
}

export interface MarketState {
  x: number;
  y: number;
  lEff: number;
  /** YES price in [0, 1] (1 / 0 once resolved). */
  price: number;
  secondsLeft: number;
  expired: boolean;
  resolved: boolean;
  winner: "yes" | "no" | null;
}

export const nowSecs = () => Math.floor(Date.now() / 1000);

export function marketState(m: MarketSnapshot, now = nowSecs()): MarketState {
  const secondsLeft = Math.max(m.endTs - now, 0);
  const lEff = m.lZero * Math.sqrt(Math.max(m.endTs - now, 1));
  const lLast = m.lZero * Math.sqrt(Math.max(m.endTs - m.lastAccrualTs, 1));
  const scale = lLast > 0 ? lEff / lLast : 0;
  const x = m.reserveYes * scale;
  const y = m.reserveNo * scale;
  const winner = m.winningSide === 1 ? "yes" : m.winningSide === 2 ? "no" : null;
  const price = winner ? (winner === "yes" ? 1 : 0) : lEff > 0 ? capitalPhi((y - x) / lEff) : 0.5;
  return { x, y, lEff, price, secondsLeft, expired: secondsLeft === 0, resolved: m.resolved, winner };
}

// ---- the pm-AMM curve: x = L(uΦ(u)+φ(u)−u), y = L(uΦ(u)+φ(u)), u = (y−x)/L ----

const base = (u: number) => u * capitalPhi(u) + phi(u);

function solveU(f: (u: number) => number, target: number, increasing: boolean): number {
  let lo = -40;
  let hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const v = f(mid);
    if (increasing ? v < target : v > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const xFromY = (y: number, L: number) => y - L * solveU(base, y / L, true);
const yFromX = (x: number, L: number) => {
  const u = solveU((v) => base(v) - v, x / L, false);
  return x + u * L;
};

function curveOut(s: MarketState, dir: SwapDirection, dIn: number): number {
  const { x, y, lEff: L } = s;
  const clampZ = (z: number) => Math.max(-Z_CLAMP, Math.min(Z_CLAMP, z));
  switch (dir) {
    case "usdcToYes":
      return dIn + (x - xFromY(y + dIn, L));
    case "usdcToNo":
      return dIn + (y - yFromX(x + dIn, L));
    case "yesToUsdc":
      return y - L * base(clampZ((y - x - dIn) / L));
    case "noToUsdc": {
      const z = clampZ((y - x + dIn) / L);
      return x - L * (base(z) - z);
    }
    case "yesToNo":
      return y - yFromX(x + dIn, L);
    case "noToYes":
      return x - xFromY(y + dIn, L);
  }
}

export interface SwapQuote {
  amountIn: number;
  /** What the user receives, raw units (net of the 2% fee). */
  out: number;
  /** Fee charged on the USDC leg, raw units. */
  fee: number;
  /** amountIn / out for buys (USDC per token); out / amountIn for sells. */
  avgPrice: number;
  priceBefore: number;
  priceAfter: number;
  /** |priceAfter - priceBefore| in probability points (0..1). */
  priceImpact: number;
}

export function quoteSwap(m: MarketSnapshot, direction: SwapDirection, amountIn: number, now = nowSecs()): SwapQuote {
  if (!Number.isFinite(amountIn) || amountIn <= 0) throw new Error("amount must be positive");
  const s = marketState(m, now);
  if (s.resolved || s.expired) throw new Error("Market is resolved or expired: no swaps");
  const usdcIn = direction === "usdcToYes" || direction === "usdcToNo";
  const usdcOut = direction === "yesToUsdc" || direction === "noToUsdc";
  const feeIn = usdcIn ? Math.floor((amountIn * FEE_BPS) / 10_000) : 0;
  const dIn = amountIn - feeIn;
  const gross = Math.max(Math.floor(curveOut(s, direction, dIn)), 0);
  const feeOut = usdcOut ? Math.floor((gross * FEE_BPS) / 10_000) : 0;
  const out = gross - feeOut;

  // Post-trade price: apply the reserve change implied by the trade.
  let x2 = s.x;
  let y2 = s.y;
  switch (direction) {
    case "usdcToYes":
      y2 = s.y + dIn;
      x2 = xFromY(y2, s.lEff);
      break;
    case "usdcToNo":
      x2 = s.x + dIn;
      y2 = yFromX(x2, s.lEff);
      break;
    // Sells: the user's tokens enter the pool, then `gross` YES+NO pairs are burned for USDC.
    case "yesToUsdc":
      x2 = s.x + dIn - gross;
      y2 = s.y - gross;
      break;
    case "noToUsdc":
      y2 = s.y + dIn - gross;
      x2 = s.x - gross;
      break;
    case "yesToNo":
      x2 = s.x + dIn;
      y2 = yFromX(x2, s.lEff);
      break;
    case "noToYes":
      y2 = s.y + dIn;
      x2 = xFromY(y2, s.lEff);
      break;
  }
  const priceAfter = s.lEff > 0 ? capitalPhi((y2 - x2) / s.lEff) : s.price;
  const avgPrice = usdcIn ? (out > 0 ? amountIn / out : Infinity) : amountIn > 0 ? out / amountIn : 0;
  return {
    amountIn,
    out,
    fee: feeIn + feeOut,
    avgPrice,
    priceBefore: s.price,
    priceAfter,
    priceImpact: Math.abs(priceAfter - s.price),
  };
}

/** `minOutput` for a swap with `slippageBps` tolerance. */
export function minOutput(q: Pick<SwapQuote, "out">, slippageBps = 100): number {
  if (slippageBps < 0 || slippageBps >= 10_000) throw new Error("invalid slippage");
  return Math.floor((q.out * (10_000 - slippageBps)) / 10_000);
}

/**
 * Smallest USDC input (raw) that buys at least `targetOut` outcome tokens.
 * Returns null if the pool cannot deliver that many tokens within `maxIn`.
 */
export function amountInForOutput(
  m: MarketSnapshot,
  direction: "usdcToYes" | "usdcToNo",
  targetOut: number,
  maxIn: number,
  now = nowSecs(),
): number | null {
  if (targetOut <= 0) return 0;
  const outAt = (a: number) => quoteSwap(m, direction, a, now).out;
  if (outAt(maxIn) < targetOut) return null;
  let lo = 1;
  let hi = maxIn;
  for (let i = 0; i < 64 && hi - lo > 1; i++) {
    const mid = Math.floor((lo + hi) / 2);
    if (outAt(mid) >= targetOut) hi = mid;
    else lo = mid;
  }
  return hi;
}
