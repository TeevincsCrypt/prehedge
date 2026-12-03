/**
 * Perpetual position math. Deterministic and unit-tested (perp.test.ts).
 *
 * Conventions
 *  - `sizeUsd` is the position NOTIONAL at entry (what the exchange calls "size").
 *  - Collateral (margin) = notional / leverage.
 *  - P&L is linear in price on the notional, NOT multiplied by leverage again:
 *      long  P&L = notional * (P / entry - 1)
 *      short P&L = notional * (1 - P / entry)
 *    Leverage only changes how much collateral backs that P&L (and therefore the
 *    return on collateral and the liquidation price).
 *  - Funding, trading fees and liquidation penalties are ignored (stated in the UI).
 *  - Once the mark price crosses the liquidation price the position is assumed closed
 *    and the loss is capped at the full collateral.
 */
import type { Asset } from "@/lib/markets/parse";

export type Side = "long" | "short";

export interface PerpPosition {
  id: string;
  asset: Asset;
  side: Side;
  /** Notional at entry, USD. */
  sizeUsd: number;
  entryPrice: number;
  leverage: number;
  /** Exchange-reported liquidation price, if the user supplied one. */
  liquidationPrice?: number;
  stopLoss?: number;
  /** How long the user intends to hold, in days (used for expiry-mismatch checks). */
  horizonDays?: number;
  /**
   * "manual"  = self-declared by the user (labelled "Manual" everywhere, never shown as verified).
   * "jupiter" = read from the user's Jupiter Perps position account on-chain (verified).
   */
  source: "manual" | "jupiter";
  /** On-chain position account (source "jupiter"). */
  account?: string;
  createdAt: number;
}

/** Default maintenance-margin ratio used when the user does not supply a liquidation price. */
export const DEFAULT_MMR = 0.005;

export function collateral(p: Pick<PerpPosition, "sizeUsd" | "leverage">): number {
  return p.sizeUsd / p.leverage;
}

export function quantity(p: Pick<PerpPosition, "sizeUsd" | "entryPrice">): number {
  return p.sizeUsd / p.entryPrice;
}

/**
 * Estimated liquidation price from isolated-margin maths:
 *   long : equity C + N(P/E − 1) = m·N·P/E  →  P = E(1 − 1/L)/(1 − m)
 *   short: equity C + N(1 − P/E) = m·N·P/E  →  P = E(1 + 1/L)/(1 + m)
 * Returns null for leverage ≤ 1 longs (cannot be liquidated by price).
 */
export function estimateLiquidationPrice(
  p: Pick<PerpPosition, "side" | "entryPrice" | "leverage">,
  mmr = DEFAULT_MMR,
): number | null {
  const { side, entryPrice: E, leverage: L } = p;
  if (side === "long") {
    if (L <= 1) return null;
    return (E * (1 - 1 / L)) / (1 - mmr);
  }
  return (E * (1 + 1 / L)) / (1 + mmr);
}

export function liquidationPrice(p: PerpPosition, mmr = DEFAULT_MMR): { price: number | null; estimated: boolean } {
  if (p.liquidationPrice && p.liquidationPrice > 0) return { price: p.liquidationPrice, estimated: false };
  return { price: estimateLiquidationPrice(p, mmr), estimated: true };
}

export function isLiquidated(p: PerpPosition, price: number, mmr = DEFAULT_MMR): boolean {
  const liq = liquidationPrice(p, mmr).price;
  if (liq === null) return false;
  return p.side === "long" ? price <= liq : price >= liq;
}

/** Raw linear P&L on the notional, ignoring liquidation. */
export function rawPnl(p: Pick<PerpPosition, "side" | "sizeUsd" | "entryPrice">, price: number): number {
  const r = price / p.entryPrice - 1;
  return p.side === "long" ? p.sizeUsd * r : -p.sizeUsd * r;
}

/** Has an (optional) stop-loss been crossed at `price`? */
export function stopTriggered(p: PerpPosition, price: number): boolean {
  if (!p.stopLoss || p.stopLoss <= 0) return false;
  return p.side === "long" ? price <= p.stopLoss : price >= p.stopLoss;
}

/**
 * P&L at `price`.
 *  - If a stop-loss is set and crossed before liquidation, the position is assumed closed AT the
 *    stop price (no gap / slippage — real flash crashes can gap through stops).
 *  - Otherwise losses are capped at collateral once liquidated.
 */
export function perpPnl(p: PerpPosition, price: number, mmr = DEFAULT_MMR): number {
  if (stopTriggered(p, price)) {
    const liq = liquidationPrice(p, mmr).price;
    const stopBeforeLiq = liq === null || (p.side === "long" ? p.stopLoss! > liq : p.stopLoss! < liq);
    if (stopBeforeLiq) return Math.max(rawPnl(p, p.stopLoss!), -collateral(p));
  }
  if (isLiquidated(p, price, mmr)) return -collateral(p);
  return Math.max(rawPnl(p, price), -collateral(p));
}

/** Distance from current price to liquidation, as a fraction of current price (positive = safe). */
export function distanceToLiquidation(p: PerpPosition, currentPrice: number, mmr = DEFAULT_MMR): number | null {
  const liq = liquidationPrice(p, mmr).price;
  if (liq === null) return null;
  return p.side === "long" ? (currentPrice - liq) / currentPrice : (liq - currentPrice) / currentPrice;
}

/** The adverse direction for this position: a long is hurt when price goes down. */
export function adverseDirection(side: Side): "below" | "above" {
  return side === "long" ? "below" : "above";
}

export interface ScenarioRow {
  movePct: number;
  price: number;
  pnl: number;
  /** P&L as % of collateral (return on margin). */
  roe: number;
  liquidated: boolean;
}

/** P&L at a set of adverse moves (e.g. -3%, -7%, -10%, -13% for a long). */
export function adverseScenarios(p: PerpPosition, currentPrice: number, moves = [0.03, 0.07, 0.1, 0.15, 0.2]): ScenarioRow[] {
  const sign = p.side === "long" ? -1 : 1;
  return moves.map((m) => {
    const price = currentPrice * (1 + sign * m);
    const pnl = perpPnl(p, price);
    return { movePct: sign * m, price, pnl, roe: pnl / collateral(p), liquidated: isLiquidated(p, price) };
  });
}

export function validatePosition(input: Partial<PerpPosition>): string[] {
  const errs: string[] = [];
  if (!input.asset) errs.push("Choose an asset.");
  if (input.side !== "long" && input.side !== "short") errs.push("Choose LONG or SHORT.");
  if (!(Number(input.sizeUsd) > 0)) errs.push("Position size must be greater than 0.");
  if (Number(input.sizeUsd) > 1e9) errs.push("Position size looks unrealistic.");
  if (!(Number(input.entryPrice) > 0)) errs.push("Entry price must be greater than 0.");
  if (!(Number(input.leverage) >= 1) || Number(input.leverage) > 200) errs.push("Leverage must be between 1x and 200x.");
  const E = Number(input.entryPrice);
  if (input.liquidationPrice !== undefined && input.liquidationPrice !== null && Number.isFinite(input.liquidationPrice)) {
    const liq = Number(input.liquidationPrice);
    if (liq <= 0) errs.push("Liquidation price must be positive.");
    else if (input.side === "long" && liq >= E) errs.push("A long's liquidation price must be below entry.");
    else if (input.side === "short" && liq <= E) errs.push("A short's liquidation price must be above entry.");
  }
  if (input.stopLoss !== undefined && input.stopLoss !== null && Number.isFinite(input.stopLoss)) {
    const sl = Number(input.stopLoss);
    if (input.side === "long" && sl >= E) errs.push("A long's stop-loss must be below entry.");
    if (input.side === "short" && sl <= E) errs.push("A short's stop-loss must be above entry.");
  }
  return errs;
}
