"use client";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "@solana/wallet-adapter-react";
import type { PublicKey } from "@solana/web3.js";
import { IS_MAINNET } from "@/lib/config";
import type { Asset } from "@/lib/markets/parse";
import type { PerpPosition } from "@/lib/risk/perp";
import {
  DOVES_FEED_IDS,
  MARKET_ACCOUNTS,
  decodeCustody,
  decodeDovesAg,
  decodePoolFees,
  decodePosition,
  positionView,
  walletPositionPdas,
  type CollateralSymbol,
  type JupCustody,
  type JupPoolFees,
  type JupPosition,
  type PerpSide,
  type PositionView,
} from "./jupiter";

type Sym = Asset | CollateralSymbol;
const SYMS: Sym[] = ["SOL", "ETH", "BTC", "USDC", "USDT"];

export interface PerpMarkets {
  custodies: Record<Sym, JupCustody>;
  /** Jupiter's execution oracle (Doves Ag): the mark price Jupiter uses */
  prices: Partial<Record<Sym, { price: number; publishTime: number }>>;
  poolFees: JupPoolFees | null;
  fetchedAt: number;
}

/** Jupiter Perps custodies + oracle prices, refreshed every 5 s (mainnet only). */
export function usePerpMarkets() {
  const { connection } = useConnection();
  return useQuery<PerpMarkets>({
    queryKey: ["jup-markets", connection.rpcEndpoint],
    enabled: IS_MAINNET,
    refetchInterval: 5_000,
    queryFn: async () => {
      const infos = await connection.getMultipleAccountsInfo(MARKET_ACCOUNTS);
      const custodies = {} as Record<Sym, JupCustody>;
      const prices: PerpMarkets["prices"] = {};
      SYMS.forEach((s, i) => {
        const c = infos[i] ? decodeCustody(infos[i]!.data) : null;
        if (!c) throw new Error(`Jupiter ${s} custody unreadable`);
        custodies[s] = c;
        const d = infos[SYMS.length + i];
        const p = d ? decodeDovesAg(d.data, DOVES_FEED_IDS[s]) : null;
        if (p) prices[s] = p;
      });
      const pool = infos[SYMS.length * 2];
      return { custodies, prices, poolFees: pool ? decodePoolFees(pool.data) : null, fetchedAt: Math.floor(Date.now() / 1000) };
    },
  });
}

export interface PerpPositionRow {
  address: string;
  asset: Asset;
  side: PerpSide;
  collateral: CollateralSymbol;
  position: JupPosition;
}

/** The wallet's open Jupiter Perps positions (every PDA PRE-HEDGE can open, plus USDT shorts). */
export function usePerpPositionRows(owner?: PublicKey | null) {
  const { connection } = useConnection();
  return useQuery<PerpPositionRow[]>({
    queryKey: ["jup-positions", connection.rpcEndpoint, owner?.toBase58()],
    enabled: IS_MAINNET && !!owner,
    refetchInterval: 8_000,
    queryFn: async () => {
      const pdas = walletPositionPdas(owner!);
      const infos = await connection.getMultipleAccountsInfo(pdas.map((p) => p.address));
      const rows: PerpPositionRow[] = [];
      infos.forEach((info, i) => {
        const pos = info ? decodePosition(info.data) : null;
        if (pos && pos.sizeUsd > 0) rows.push({ address: pdas[i].address.toBase58(), asset: pdas[i].asset, side: pdas[i].side, collateral: pdas[i].collateral, position: pos });
      });
      return rows;
    },
  });
}

export interface LivePerpPosition extends PerpPositionRow {
  mark: number | null;
  view: PositionView | null;
}

/** Positions joined with marks and fees, plus their PerpPosition form for the risk engine. */
export function useLivePerpPositions(owner?: PublicKey | null) {
  const markets = usePerpMarkets();
  const rows = usePerpPositionRows(owner);
  const live = useMemo<LivePerpPosition[]>(() => {
    const m = markets.data;
    return (rows.data ?? []).map((r) => {
      const mark = m?.prices[r.asset]?.price ?? null;
      const collateralCustody = m ? (r.side === "long" ? m.custodies[r.asset] : m.custodies[r.collateral]) : null;
      const view = m && mark && collateralCustody ? positionView(r.position, mark, collateralCustody, m.custodies[r.asset], Math.floor(Date.now() / 1000)) : null;
      return { ...r, mark, view };
    });
  }, [rows.data, markets.data]);
  const asPerpPositions = useMemo<PerpPosition[]>(
    () =>
      live.map((l) => ({
        id: l.address,
        account: l.address,
        asset: l.asset,
        side: l.side,
        sizeUsd: l.position.sizeUsd,
        entryPrice: l.position.entryPrice,
        leverage: l.position.collateralUsd > 0 ? l.position.sizeUsd / l.position.collateralUsd : 1,
        liquidationPrice: l.view?.liquidationPrice ?? undefined,
        source: "jupiter",
        createdAt: l.position.openTime * 1000,
      })),
    [live],
  );
  return { live, asPerpPositions, markets, rows, isLoading: rows.isLoading || markets.isLoading };
}
