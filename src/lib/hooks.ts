"use client";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import type { MarketDTO, MarketsResponse } from "@/lib/markets/types";
import type { HedgeMarket } from "@/lib/risk/engine";
import { CLUSTER, COLLATERAL_MINT } from "@/lib/config";
import { STALE_AFTER_SECS, type PythPrice } from "@/lib/pyth";
import type { Asset } from "@/lib/markets/parse";
import { useAppStore } from "@/lib/store";

export function useMarkets() {
  return useQuery<MarketsResponse>({
    queryKey: ["markets"],
    queryFn: async () => {
      const r = await fetch("/api/markets");
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
      return body;
    },
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });
}

export function toHedgeMarket(m: MarketDTO): HedgeMarket | null {
  if (!m.terms) return null;
  return {
    pda: m.pda,
    marketId: m.marketId,
    name: m.name,
    asset: m.terms.asset,
    direction: m.terms.direction,
    strike: m.terms.strike,
    inclusive: m.terms.inclusive,
    settlement: m.terms.settlement,
    termsSource: m.termsSource,
    resolutionRule: m.resolutionRule,
    authority: m.authority,
    endTs: m.endTs,
    snapshot: m.snapshot,
    yesPrice: m.yesPrice,
    poolValueUsd: m.poolValueUsd,
  };
}

export function useHedgeMarkets() {
  const q = useMarkets();
  const hedge = useMemo(() => {
    const now = Date.now() / 1000;
    return (q.data?.markets ?? [])
      // < 10 min to expiry is useless as protection (and the engine skips it too)
      .filter((m) => m.tradable && !m.snapshot.resolved && m.endTs > now + 600)
      .map(toHedgeMarket)
      .filter((m): m is HedgeMarket => m !== null);
  }, [q.data]);
  return { ...q, hedge };
}

export interface PriceView extends PythPrice {
  ageSecs: number;
  stale: boolean;
}

export function usePrices(): { prices: Partial<Record<Asset, PriceView>>; isLoading: boolean; error: Error | null } {
  const q = useMarkets();
  const prices = useMemo(() => {
    const now = Date.now() / 1000;
    const out: Partial<Record<Asset, PriceView>> = {};
    for (const [k, v] of Object.entries(q.data?.prices ?? {})) {
      if (!v) continue;
      const ageSecs = Math.max(0, Math.round(now - v.publishTime));
      out[k as Asset] = { ...v, ageSecs, stale: ageSecs > STALE_AFTER_SECS };
    }
    return out;
  }, [q.data]);
  return { prices, isLoading: q.isLoading, error: q.error };
}

export interface WalletBalances {
  sol: number;
  usdc: number;
  /** mint → ui amount */
  tokens: Record<string, number>;
}

export function useBalances(owner: PublicKey | null | undefined) {
  const { connection } = useConnection();
  return useQuery<WalletBalances>({
    queryKey: ["balances", owner?.toBase58()],
    enabled: !!owner,
    refetchInterval: 20_000,
    queryFn: async () => {
      const [lamports, accts] = await Promise.all([
        connection.getBalance(owner!),
        connection.getParsedTokenAccountsByOwner(owner!, { programId: TOKEN_PROGRAM_ID }),
      ]);
      const tokens: Record<string, number> = {};
      for (const a of accts.value) {
        const info = a.account.data.parsed?.info;
        if (!info) continue;
        const amt = Number(info.tokenAmount?.uiAmount ?? 0);
        tokens[info.mint] = (tokens[info.mint] ?? 0) + amt;
      }
      return { sol: lamports / LAMPORTS_PER_SOL, usdc: tokens[COLLATERAL_MINT.toBase58()] ?? 0, tokens };
    },
  });
}

export interface Holding {
  market: MarketDTO;
  side: "yes" | "no";
  tokens: number;
  /** current mark = probability × tokens (what the AMM roughly implies; not a sell quote). */
  markValue: number;
  /** Cost basis from PRE-HEDGE's verified tx log (null if acquired elsewhere). */
  costBasis: number | null;
  status: "active" | "awaiting-resolution" | "won" | "lost";
}

/** On-chain outcome-token balances joined to pm-AMM markets. */
export function useHoldings(owner: PublicKey | null | undefined) {
  const bal = useBalances(owner);
  const mk = useMarkets();
  const activity = useAppStore((s) => s.activity);
  const holdings = useMemo<Holding[]>(() => {
    if (!bal.data || !mk.data) return [];
    const now = Date.now() / 1000;
    const out: Holding[] = [];
    for (const m of mk.data.markets) {
      for (const side of ["yes", "no"] as const) {
        const mint = side === "yes" ? m.yesMint : m.noMint;
        const tokens = bal.data.tokens[mint] ?? 0;
        if (tokens <= 0) continue;
        const p = side === "yes" ? m.yesPrice : 1 - m.yesPrice;
        const winner = m.snapshot.winningSide === 1 ? "yes" : m.snapshot.winningSide === 2 ? "no" : null;
        const status: Holding["status"] = m.snapshot.resolved
          ? winner === side
            ? "won"
            : "lost"
          : m.endTs <= now || !m.tradable
            ? "awaiting-resolution"
            : "active";
        // verified cost basis: sum of collateral spent on buys of this market+side, minus sells
        const rel = activity.filter((a) => a.marketPda === m.pda && a.side === side && a.status === "confirmed" && a.verified && a.wallet === owner?.toBase58());
        const cost = rel.length ? rel.reduce((s, a) => s - (a.verified!.collateralDelta ?? 0), 0) : null;
        out.push({ market: m, side, tokens, markValue: tokens * p, costBasis: cost, status });
      }
    }
    return out.sort((a, b) => a.market.endTs - b.market.endTs);
  }, [bal.data, mk.data, activity, owner]);
  return { holdings, isLoading: bal.isLoading || mk.isLoading, balances: bal.data, refetch: bal.refetch };
}

const GENESIS: Record<string, string> = {
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
};

/** Verifies the RPC really is the cluster we claim to trade on. */
export function useNetworkCheck() {
  const { connection } = useConnection();
  return useQuery({
    queryKey: ["genesis", connection.rpcEndpoint],
    staleTime: Infinity,
    queryFn: async () => {
      const g = await connection.getGenesisHash();
      return { ok: g === GENESIS[CLUSTER], genesis: g };
    },
  });
}
