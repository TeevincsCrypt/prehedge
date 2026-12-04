"use client";
import { useMemo } from "react";
import { useSigner } from "@/components/providers";
import { useHedgeMarkets, useHoldings, usePrices, type Holding } from "@/lib/hooks";
import { useAppStore, useManualPositions } from "@/lib/store";
import { collateral, perpPnl, type PerpPosition } from "@/lib/risk/perp";
import { combinedAt, type HedgeLeg } from "@/lib/risk/hedge";
import { recommend, stressPriceFor, type Recommendation } from "@/lib/risk/engine";
import { hedgeCostNow, hedgeValueNow } from "@/lib/risk/pnl";
import type { Asset } from "@/lib/markets/parse";
import { useLivePerpPositions } from "@/lib/perps/hooks";

export function holdingToLeg(h: Holding): HedgeLeg | null {
  if (!h.market.terms) return null;
  return {
    marketPda: h.market.pda,
    marketName: h.market.name,
    side: h.side,
    tokens: h.tokens,
    // Unknown cost basis (acquired outside PRE-HEDGE) → use the current mark as an estimate.
    cost: h.costBasis ?? h.markValue,
    terms: { asset: h.market.terms.asset, direction: h.market.terms.direction, strike: h.market.terms.strike, inclusive: h.market.terms.inclusive },
    expiryTs: h.market.endTs,
  };
}

export interface AssetRisk {
  asset: Asset;
  positions: PerpPosition[];
  spot: number | null;
  notional: number;
  collateral: number;
  stressPrice: number | null;
  lossAtStress: number;
  legs: HedgeLeg[];
  hedgeAtStress: number; // net hedge result at stress
  coverageAtStress: number | null;
  /** Live (mark-to-market) P&L: perps at the current price, hedges at their current value. */
  now: { perp: number; hedge: number; net: number };
}

export function usePortfolio() {
  const manualPositions = useManualPositions();
  const settings = useAppStore((s) => s.settings);
  const { prices } = usePrices();
  const { signer } = useSigner();
  // Verified positions read from the wallet's Jupiter Perps accounts (mainnet), next to manual ones.
  const { asPerpPositions: chainPositions, live: perpLive } = useLivePerpPositions(signer?.publicKey);
  const positions = useMemo(() => [...chainPositions, ...manualPositions], [chainPositions, manualPositions]);
  const { holdings, isLoading: holdingsLoading, balances } = useHoldings(signer?.publicKey);
  const { hedge, isLoading: marketsLoading, error: marketsError, data } = useHedgeMarkets();

  const legs = useMemo(() => holdings.filter((h) => h.status !== "lost").map(holdingToLeg).filter((l): l is HedgeLeg => !!l), [holdings]);

  const byAsset = useMemo<AssetRisk[]>(() => {
    const assets: Asset[] = ["SOL", "BTC", "ETH"];
    return assets
      .map((asset) => {
        const ps = positions.filter((p) => p.asset === asset);
        const ls = legs.filter((l) => l.terms.asset === asset);
        const spot = prices[asset]?.price ?? null;
        const notional = ps.reduce((s, p) => s + p.sizeUsd, 0);
        const coll = ps.reduce((s, p) => s + collateral(p), 0);
        // stress: worst of each position's stress price in its adverse direction (use first position's side)
        let stressPrice: number | null = null;
        let lossAtStress = 0;
        let hedgeAtStress = 0;
        if (spot && ps.length) {
          stressPrice = stressPriceFor(ps[0], spot, settings.stressMove);
          const c = combinedAt(ps, ls, stressPrice);
          lossAtStress = Math.max(0, -ps.reduce((s, p) => s + perpPnl(p, stressPrice!), 0));
          hedgeAtStress = c.hedgePayout - c.hedgeCost;
        }
        const perpNow = spot ? ps.reduce((s, p) => s + perpPnl(p, spot), 0) : 0;
        const hs = holdings.filter((h) => h.market.terms?.asset === asset);
        const hedgeNow = hs.reduce((s, h) => s + hedgeValueNow(h) - hedgeCostNow(h), 0);
        return {
          asset,
          positions: ps,
          spot,
          notional,
          collateral: coll,
          stressPrice,
          lossAtStress,
          legs: ls,
          hedgeAtStress,
          coverageAtStress: lossAtStress > 0 ? Math.max(0, hedgeAtStress) / lossAtStress : null,
          now: { perp: perpNow, hedge: hedgeNow, net: perpNow + hedgeNow },
        };
      })
      .filter((a) => a.positions.length || a.legs.length);
  }, [positions, legs, holdings, prices, settings.stressMove]);

  const recommendations = useMemo(() => {
    const out: { position: PerpPosition; rec: Recommendation }[] = [];
    for (const p of positions) {
      const pv = prices[p.asset];
      if (!pv) continue;
      for (const rec of recommend(p, hedge, {
        currentPrice: pv.price,
        coverageTarget: settings.coverageTarget,
        maxSpend: settings.maxSpend,
        stressMove: settings.stressMove,
        priceStale: pv.stale,
      }))
        out.push({ position: p, rec });
    }
    return out.sort((a, b) => b.rec.score - a.rec.score);
  }, [positions, prices, hedge, settings]);

  const totals = useMemo(() => {
    const notional = positions.reduce((s, p) => s + p.sizeUsd, 0);
    const coll = positions.reduce((s, p) => s + collateral(p), 0);
    const unrealized = positions.reduce((s, p) => {
      const px = prices[p.asset]?.price;
      return px ? s + perpPnl(p, px) : s;
    }, 0);
    const lossAtStress = byAsset.reduce((s, a) => s + a.lossAtStress, 0);
    const hedgeAtStress = byAsset.reduce((s, a) => s + Math.max(0, a.hedgeAtStress), 0);
    const protectionPayout = holdings.filter((h) => h.status !== "lost").reduce((s, h) => s + h.tokens, 0);
    const protectionCost = legs.reduce((s, l) => s + l.cost, 0);
    const protectionMark = holdings.filter((h) => h.status !== "lost").reduce((s, h) => s + h.markValue, 0);
    // Live net P&L: perps marked at the current price + hedges at their current value minus their cost.
    const hedgeValue = holdings.reduce((s, h) => s + hedgeValueNow(h), 0);
    const hedgeCost = holdings.reduce((s, h) => s + hedgeCostNow(h), 0);
    const hedgePnl = hedgeValue - hedgeCost;
    return {
      hedgeValue,
      hedgePnl,
      netNow: unrealized + hedgePnl,
      unknownHedgeCost: holdings.filter((h) => h.costBasis === null).length,
      notional,
      collateral: coll,
      unrealized,
      lossAtStress,
      hedgeAtStress,
      coverage: lossAtStress > 0 ? hedgeAtStress / lossAtStress : null,
      protectionPayout,
      protectionCost,
      protectionMark,
    };
  }, [positions, prices, byAsset, holdings, legs]);

  return { positions, manualPositions, chainPositions, perpLive, prices, holdings, legs, byAsset, recommendations, totals, hedge, marketsLoading, marketsError, holdingsLoading, balances, settings, marketsData: data };
}
