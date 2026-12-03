/**
 * Smart Hedge Engine — deterministic, transparent, testable (engine.test.ts).
 *
 * For one perpetual position and the set of LIVE pm-AMM markets it:
 *   A. models downside exposure (loss at the trigger price and at a stress price),
 *   B. finds markets whose payout is triggered by the adverse move,
 *   C. sizes a protection leg with EXACT pm-AMM quotes (2% fee + price impact included),
 *   D/E. computes the potential offset and the coverage ratio,
 *   F. ranks candidates and explains every number and every basis-risk caveat.
 *
 * It never executes anything: the user reviews, approves and signs each trade.
 */
import { amountInForOutput, marketState, quoteSwap, type MarketSnapshot } from "@/lib/pmamm/quote";
import type { Asset, Direction, Settlement } from "@/lib/markets/parse";
import {
  collateral,
  liquidationPrice,
  perpPnl,
  type PerpPosition,
} from "./perp";
import { protectiveSide, sidePays, type OutcomeSide } from "./hedge";

const RAW = 1_000_000;

/** Normalised view of a live pm-AMM market used by the engine and the UI. */
export interface HedgeMarket {
  pda: string;
  marketId: string;
  name: string;
  asset: Asset;
  direction: Direction;
  strike: number;
  inclusive: boolean;
  settlement: Settlement;
  /** "prehedge": terms published in PRE-HEDGE's registry with a Pyth rule. "parsed": inferred from the title. */
  termsSource: "prehedge" | "oracle" | "parsed";
  resolutionRule?: string;
  authority: string;
  endTs: number;
  snapshot: MarketSnapshot;
  /** Current YES probability (accrued to now). */
  yesPrice: number;
  /** Pool value V(P) = L_eff·φ(Φ⁻¹(P)) in collateral units — a liquidity indicator. */
  poolValueUsd: number;
}

export type FlagLevel = "info" | "warn" | "risk";
export interface BasisFlag {
  code: string;
  level: FlagLevel;
  text: string;
}

export interface Recommendation {
  market: HedgeMarket;
  side: OutcomeSide;
  /** Price at which the leg starts paying. */
  triggerPrice: number;
  stressPrice: number;
  /** Perp loss (positive number) at the trigger / stress price. */
  lossAtTrigger: number;
  lossAtStress: number;
  /** Proposed spend, collateral units (fees included). */
  cost: number;
  fee: number;
  tokens: number;
  avgPrice: number;
  impliedProbability: number;
  priceImpact: number;
  /** Payout if the leg wins = tokens (1 unit each). */
  payout: number;
  /** payout − cost: what the hedge adds to the combined result when it pays. */
  netIfPaid: number;
  /** Max loss on the hedge leg itself = cost. */
  maxLoss: number;
  coverageAtTrigger: number | null;
  coverageAtStress: number | null;
  costPctOfNotional: number;
  /** Fraction of the requested coverage that liquidity/budget allowed (1 = fully sized). */
  sizingFill: number;
  daysToExpiry: number;
  score: number;
  flags: BasisFlag[];
  summary: string;
}

export interface EngineOptions {
  currentPrice: number;
  /** Target share of the stress-scenario loss to offset with the NET hedge payout (0..1). */
  coverageTarget?: number;
  /** Adverse move used as the stress scenario if it is milder than liquidation. */
  stressMove?: number;
  /** Max spend on one leg, collateral units. */
  maxSpend?: number;
  /** Max acceptable price impact on the pm-AMM curve (probability points). */
  maxImpact?: number;
  now?: number;
  priceStale?: boolean;
}

export const ENGINE_DEFAULTS = {
  coverageTarget: 0.5,
  stressMove: 0.15,
  maxImpact: 0.12,
};

function clamp(x: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, x));
}

const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function stressPriceFor(p: PerpPosition, currentPrice: number, stressMove = ENGINE_DEFAULTS.stressMove): number {
  const liq = liquidationPrice(p).price;
  if (p.side === "long") {
    const s = currentPrice * (1 - stressMove);
    return liq !== null ? Math.max(s, liq * 0.999) : s;
  }
  const s = currentPrice * (1 + stressMove);
  return liq !== null ? Math.min(s, liq * 1.001) : s;
}

/** Does this market's protective side pay in the adverse tail (and not trivially already)? */
export function isRelevant(p: PerpPosition, m: HedgeMarket, currentPrice: number): boolean {
  if (m.asset !== p.asset) return false;
  const side = protectiveSide(p.side, m.direction);
  // Must pay at a sufficiently adverse price…
  const deep = p.side === "long" ? currentPrice * 0.6 : currentPrice * 1.4;
  if (!sidePays(m, side, deep)) return false;
  // …and must NOT pay in a strongly favourable scenario (else it isn't protection).
  const good = p.side === "long" ? currentPrice * 1.4 : currentPrice * 0.6;
  if (sidePays(m, side, good)) return false;
  // Ignore strikes absurdly far from the market (stale/odd titles like "ETH < 41.7 USD").
  const dist = Math.abs(m.strike / currentPrice - 1);
  return dist <= 0.45;
}

export function recommend(p: PerpPosition, markets: HedgeMarket[], opts: EngineOptions): Recommendation[] {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const S = opts.currentPrice;
  const target = clamp(opts.coverageTarget ?? ENGINE_DEFAULTS.coverageTarget, 0.05, 1.5);
  const maxImpact = opts.maxImpact ?? ENGINE_DEFAULTS.maxImpact;
  const maxSpend = opts.maxSpend ?? Math.max(25, p.sizeUsd * 0.1);
  const stress = stressPriceFor(p, S, opts.stressMove);
  const lossAtStress = Math.max(0, -perpPnl(p, stress));
  const liq = liquidationPrice(p);

  const out: Recommendation[] = [];
  for (const m of markets) {
    const st = marketState(m.snapshot, now);
    if (st.resolved || st.expired || st.secondsLeft < 600) continue;
    if (!isRelevant(p, m, S)) continue;

    const side = protectiveSide(p.side, m.direction);
    const direction = side === "yes" ? "usdcToYes" : "usdcToNo";
    const trigger = m.strike;
    const lossAtTrigger = Math.max(0, -perpPnl(p, trigger));

    // C. Size: smallest spend `a` with out(a) − a ≥ target × lossAtStress, within budget + impact limits.
    const want = target * lossAtStress;
    let cost = 0;
    let quote: ReturnType<typeof quoteSwap> | null = null;
    try {
      const capByImpact = (a: number) => quoteSwap(m.snapshot, direction, a, now).priceImpact <= maxImpact;
      // largest spend allowed by impact (binary search), bounded by maxSpend
      let hiCap = Math.floor(maxSpend * RAW);
      if (!capByImpact(hiCap)) {
        let lo = RAW / 100;
        let hi = hiCap;
        for (let i = 0; i < 50 && hi - lo > RAW / 100; i++) {
          const mid = Math.floor((lo + hi) / 2);
          if (capByImpact(mid)) lo = mid;
          else hi = mid;
        }
        hiCap = lo;
      }
      if (hiCap < RAW) continue; // can't even place 1 unit within the impact limit
      const netAt = (a: number) => quoteSwap(m.snapshot, direction, a, now).out - a;
      let a: number;
      if (want <= 0) {
        a = Math.min(hiCap, 10 * RAW);
      } else if (netAt(hiCap) < want * RAW) {
        a = hiCap; // liquidity/budget-limited: best effort
      } else {
        let lo = 1;
        let hi = hiCap;
        for (let i = 0; i < 60 && hi - lo > 1; i++) {
          const mid = Math.floor((lo + hi) / 2);
          if (netAt(mid) >= want * RAW) hi = mid;
          else lo = mid;
        }
        a = hi;
      }
      quote = quoteSwap(m.snapshot, direction, a, now);
      cost = a / RAW;
    } catch {
      continue;
    }
    if (!quote || quote.out <= 0) continue;

    const tokens = quote.out / RAW;
    const fee = quote.fee / RAW;
    const netIfPaid = tokens - cost;
    const sideProb = side === "yes" ? st.price : 1 - st.price;
    const coverageAtTrigger = lossAtTrigger > 0 ? netIfPaid / lossAtTrigger : null;
    const coverageAtStress = lossAtStress > 0 ? netIfPaid / lossAtStress : null;
    const sizingFill = want > 0 ? clamp(netIfPaid / want, 0, 1) : 1;
    const daysToExpiry = st.secondsLeft / 86_400;

    // ---- basis-risk flags ----
    const flags: BasisFlag[] = [];
    const adverseGap = Math.abs(trigger / S - 1);
    if ((p.side === "long" && trigger < S) || (p.side === "short" && trigger > S)) {
      flags.push({
        code: "gap",
        level: "info",
        text: `No payout for moves between $${fmt(S)} and $${fmt(trigger)} (${fmt(adverseGap * 100, 1)}% move): losses in that zone are unhedged.`,
      });
    } else {
      flags.push({
        code: "itm",
        level: "warn",
        text: `Strike $${fmt(trigger)} is already crossed at the current price — this leg is priced as likely to pay and is expensive.`,
      });
    }
    if (m.settlement === "touch")
      flags.push({
        code: "touch",
        level: "warn",
        text:
          m.termsSource === "oracle"
            ? "Pays on a touch: if the price hits the strike at any time before the deadline, the program records it on-chain and the market stops trading (it pays even if the price recovers). The touch is decided by the program's price feed, not your exchange's mark."
            : "Title suggests a 'touch/by' condition; payout depends on how the creator resolves intra-period moves.",
      });
    if (m.settlement === "unspecified")
      flags.push({ code: "unspecified", level: "warn", text: "Title does not say whether settlement is at expiry or on touch." });
    if (m.termsSource === "parsed")
      flags.push({
        code: "resolver",
        level: "warn",
        text: `Third-party market: terms parsed from the title; resolved manually by its creator (${m.authority.slice(0, 4)}…${m.authority.slice(-4)}).`,
      });
    else if (m.termsSource === "oracle")
      flags.push({
        code: "oracle-terms",
        level: "info",
        text: m.resolutionRule ?? "Strike, direction and Pyth feed are stored on-chain by the market's oracle program.",
      });
    else
      flags.push({
        code: "prehedge-terms",
        level: "info",
        text: m.resolutionRule ?? "PRE-HEDGE market with published Pyth settlement terms.",
      });
    const horizon = p.horizonDays ?? 7;
    if (daysToExpiry < horizon * 0.8)
      flags.push({
        code: "expiry-early",
        level: "warn",
        text: `Expires in ${fmt(daysToExpiry, 1)}d but you plan to hold ~${horizon}d: protection ends before your horizon.`,
      });
    if (daysToExpiry > horizon * 2.5)
      flags.push({
        code: "expiry-late",
        level: "info",
        text: `Expires in ${fmt(daysToExpiry, 1)}d — well after your ~${horizon}d horizon; you would need to sell the tokens back (at market) when you close.`,
      });
    if (quote.priceImpact > 0.05 || m.poolValueUsd < 50)
      flags.push({
        code: "liquidity",
        level: "warn",
        text: `Thin liquidity: this size moves the price ${fmt(quote.priceImpact * 100, 1)} pts (pool value ≈ $${fmt(m.poolValueUsd, 0)}).`,
      });
    if (sizingFill < 0.99 && want > 0)
      flags.push({
        code: "undersized",
        level: "warn",
        text: `Budget/liquidity limits cap this hedge at ${fmt(sizingFill * 100, 0)}% of your ${fmt(target * 100, 0)}% coverage target.`,
      });
    if (liq.price !== null && (p.side === "long" ? liq.price > trigger : liq.price < trigger))
      flags.push({
        code: "liq-first",
        level: "risk",
        text: `Your position is liquidated at $${fmt(liq.price)} before this pays at $${fmt(trigger)}; the payout would only offset a realised loss.`,
      });
    if (lossAtTrigger === 0)
      flags.push({ code: "no-loss-at-trigger", level: "info", text: "Your position is not losing at the trigger price (entry is beyond the strike)." });
    if (opts.priceStale)
      flags.push({ code: "stale", level: "risk", text: "Reference price is stale — recommendations may be off." });

    // ---- score (0..100), fully deterministic ----
    const coverageScore = clamp(coverageAtStress ?? 0, 0, 1) * 45;
    const multiple = cost > 0 ? tokens / cost : 0;
    const efficiencyScore = clamp((multiple - 1) / 9, 0, 1) * 20;
    const proximityScore = (1 - clamp(adverseGap / 0.25, 0, 1)) * 20;
    const termsScore = m.termsSource === "prehedge" ? 15 : m.termsSource === "oracle" ? 11 : m.settlement === "at-expiry" ? 8 : 3;
    const penalties = flags.reduce((s, f) => s + (f.level === "risk" ? 10 : f.code === "expiry-early" ? 8 : f.code === "expiry-late" ? 6 : f.code === "liquidity" ? 6 : f.code === "itm" ? 10 : f.code === "touch" || f.code === "unspecified" ? 4 : 0), 0);
    const undersizedPenalty = want > 0 ? (1 - sizingFill) * 15 : 0;
    const score = clamp(Math.round(coverageScore + efficiencyScore + proximityScore + termsScore - penalties - undersizedPenalty), 0, 100);

    const summary =
      `Spend $${fmt(cost)} on ${side.toUpperCase()} (${fmt(sideProb * 100, 1)}% implied) for ${fmt(tokens)} tokens. ` +
      `If ${m.asset} settles ${side === "yes" ? m.direction : m.direction === "below" ? "at/above" : "at/below"} $${fmt(trigger)} you receive $${fmt(tokens)} ` +
      `(net +$${fmt(netIfPaid)}), offsetting ${coverageAtStress !== null ? fmt(coverageAtStress * 100, 0) + "%" : "—"} of the modelled $${fmt(lossAtStress)} loss at $${fmt(stress)}. ` +
      `If it does not pay, you lose the $${fmt(cost)} premium.`;

    out.push({
      market: m,
      side,
      triggerPrice: trigger,
      stressPrice: stress,
      lossAtTrigger,
      lossAtStress,
      cost,
      fee,
      tokens,
      avgPrice: cost / tokens,
      impliedProbability: sideProb,
      priceImpact: quote.priceImpact,
      payout: tokens,
      netIfPaid,
      maxLoss: cost,
      coverageAtTrigger,
      coverageAtStress,
      costPctOfNotional: cost / p.sizeUsd,
      sizingFill,
      daysToExpiry,
      score,
      flags,
      summary,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Collateral share helper re-exported for UI convenience. */
export { collateral };
export { amountInForOutput };
