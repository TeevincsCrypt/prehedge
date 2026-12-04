"use client";
import * as React from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink, RefreshCw, Search, Store } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Empty, Hint, Notice, Panel, Pill, Segmented, Skeleton, Td, Th } from "@/components/ui";
import { TradeDialog } from "@/components/trade-dialog";
import { useHedgeMarkets, usePrices } from "@/lib/hooks";
import { useAppStore, useManualPositions } from "@/lib/store";
import { cn, price, timeLeft, usd, utcDate, ago } from "@/lib/format";
import { COLLATERAL_SYMBOL, NETWORK_LABEL, explorerAccount } from "@/lib/config";
import { TermsPill } from "@/components/common";
import type { HedgeMarket } from "@/lib/risk/engine";
import { protectiveSide } from "@/lib/risk/hedge";
import { marketState } from "@/lib/pmamm/quote";

type AssetF = "all" | "SOL" | "BTC" | "ETH";
type DirF = "all" | "drop" | "rise";
type ExpF = "all" | "24h" | "7d" | "long";
type TermsF = "all" | "prehedge" | "expiry";
type ProbF = "any" | "mid" | "tail";
type LiqF = "0" | "25" | "100";

function MarketsInner() {
  const sp = useSearchParams();
  const { hedge, isLoading, error, data, refetch, isFetching } = useHedgeMarkets();
  const { prices } = usePrices();
  const positions = useManualPositions();
  const [q, setQ] = React.useState(sp.get("q") ?? "");
  const [asset, setAsset] = React.useState<AssetF>((sp.get("asset") as AssetF) ?? "all");
  const [dir, setDir] = React.useState<DirF>("all");
  const [exp, setExp] = React.useState<ExpF>("all");
  const [terms, setTerms] = React.useState<TermsF>("all");
  const [prob, setProb] = React.useState<ProbF>("any");
  const [liq, setLiq] = React.useState<LiqF>("0");
  const [sort, setSort] = React.useState<"expiry" | "liquidity" | "strike">("expiry");
  const [trade, setTrade] = React.useState<{ m: HedgeMarket; side?: "yes" | "no" } | null>(null);

  React.useEffect(() => setQ(sp.get("q") ?? ""), [sp]);

  const now = Date.now() / 1000;
  const rows = React.useMemo(() => {
    const out = hedge.filter((m) => {
      if (asset !== "all" && m.asset !== asset) return false;
      if (q && !m.name.toLowerCase().includes(q.toLowerCase()) && !m.marketId.includes(q)) return false;
      // "pays on drop": below-YES or above-NO exists in every market; classify by the YES side's condition
      if (dir === "drop" && m.direction !== "below") return false;
      if (dir === "rise" && m.direction !== "above") return false;
      const left = m.endTs - now;
      if (exp === "24h" && left > 86400) return false;
      if (exp === "7d" && (left <= 86400 || left > 7 * 86400)) return false;
      if (exp === "long" && left <= 7 * 86400) return false;
      if (terms === "prehedge" && m.termsSource === "parsed") return false;
      if (terms === "expiry" && m.settlement !== "at-expiry") return false;
      if (prob === "mid" && (m.yesPrice < 0.2 || m.yesPrice > 0.8)) return false;
      if (prob === "tail" && m.yesPrice >= 0.2 && m.yesPrice <= 0.8) return false;
      if (m.poolValueUsd < Number(liq)) return false;
      return true;
    });
    out.sort((a, b) =>
      sort === "liquidity" ? b.poolValueUsd - a.poolValueUsd : sort === "strike" ? a.strike - b.strike : a.endTs - b.endTs,
    );
    // Markets with verifiable terms first (PRE-HEDGE registry, then on-chain oracle terms) within the chosen sort
    const rank = { prehedge: 0, oracle: 1, parsed: 2 } as const;
    return out.sort((a, b) => rank[a.termsSource] - rank[b.termsSource]);
  }, [hedge, asset, q, dir, exp, terms, prob, liq, sort, now]);

  return (
    <AppShell
      title="Hedge Markets"
      subtitle={data ? `${hedge.length} live price-threshold markets found in ${data.liveMarkets} live of ${data.totalMarkets.toLocaleString()} pm-AMM markets · updated ${ago(data.fetchedAt)}` : "Live PREDICT pm-AMM markets on Solana"}
      actions={
        <Button variant="secondary" onClick={() => refetch()} loading={isFetching} className="hidden sm:inline-flex" aria-label="Refresh markets">
          <RefreshCw className="h-4 w-4" />
        </Button>
      }
    >
      <Panel className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex h-10 flex-1 items-center gap-2 rounded-[12px] border border-line px-3 focus-within:border-brand">
            <Search className="h-4 w-4 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search market titles or ids" className="w-full bg-transparent text-[13px] outline-none" aria-label="Search markets" />
          </div>
          <Segmented value={asset} onChange={setAsset} options={[{ value: "all", label: "All" }, { value: "SOL", label: "SOL" }, { value: "BTC", label: "BTC" }, { value: "ETH", label: "ETH" }]} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={dir} onChange={setDir} options={[{ value: "all", label: "Any type" }, { value: "drop", label: "“Below K”" }, { value: "rise", label: "“Above K”" }]} />
          <Segmented size="sm" value={exp} onChange={setExp} options={[{ value: "all", label: "Any expiry" }, { value: "24h", label: "≤ 24h" }, { value: "7d", label: "1–7d" }, { value: "long", label: "> 7d" }]} />
          <Segmented size="sm" value={prob} onChange={setProb} options={[{ value: "any", label: "Any prob." }, { value: "mid", label: "20–80%" }, { value: "tail", label: "Tails" }]} />
          <Segmented size="sm" value={liq} onChange={setLiq} options={[{ value: "0", label: "Any liq." }, { value: "25", label: "≥ $25" }, { value: "100", label: "≥ $100" }]} />
          <Segmented size="sm" value={terms} onChange={setTerms} options={[{ value: "all", label: "All terms" }, { value: "expiry", label: "At-expiry" }, { value: "prehedge", label: "Verifiable terms" }]} />
          <div className="ml-auto flex items-center gap-1.5 text-[12px] text-ink-3">
            Sort
            <Segmented size="sm" value={sort} onChange={setSort} options={[{ value: "expiry", label: "Expiry" }, { value: "liquidity", label: "Liquidity" }, { value: "strike", label: "Strike" }]} />
          </div>
        </div>
      </Panel>

      <Notice tone="neutral" className="mt-3">
        Every market below is a live account of the PREDICT pm-AMM program on {NETWORK_LABEL}. <b>On-chain terms</b>: the strike, direction and Pyth feed are stored on-chain by the oracle program that controls the market. <b>Pyth rule</b>: created by PRE-HEDGE with published settlement terms. <b>Parsed</b>: third-party markets whose terms were read from the title and that are resolved manually by their creators.
      </Notice>

      <Panel className="mt-3 overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : error ? (
          <Empty icon={Store} title="Could not load markets" body={(error as Error).message} action={<Button onClick={() => refetch()}>Retry</Button>} />
        ) : rows.length === 0 ? (
          <Empty icon={Store} title="No markets match" body="Try widening the filters. PRE-HEDGE only lists markets that exist on-chain right now." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-line bg-panel-2/60">
                <tr>
                  <Th>Market</Th>
                  <Th>Condition</Th>
                  <Th>Expiry</Th>
                  <Th className="text-right">YES</Th>
                  <Th className="text-right">NO</Th>
                  <Th className="text-right"><span className="inline-flex items-center gap-1">Liquidity <Hint text={`Pool value V = L_eff·φ(Φ⁻¹(P)) in ${COLLATERAL_SYMBOL}, accrued to now. Liquidity decays toward expiry by design (L_eff = L₀√(T−t)).`} /></span></Th>
                  <Th>Terms</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((m) => {
                  const pos = positions.find((p) => p.asset === m.asset);
                  const pSide = pos ? protectiveSide(pos.side, m.direction) : null;
                  const st = marketState(m.snapshot);
                  const spot = prices[m.asset]?.price;
                  const dist = spot ? m.strike / spot - 1 : null;
                  return (
                    <tr key={m.pda} className="hover:bg-panel-2/50">
                      <Td className="max-w-[320px]">
                        <div className="flex items-center gap-2.5">
                          <AssetMark asset={m.asset} size={26} />
                          <div className="min-w-0">
                            <div className="truncate font-medium" title={m.name}>{m.name}</div>
                            <a href={explorerAccount(m.pda)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-brand-600">#{m.marketId} <ExternalLink className="h-2.5 w-2.5" /></a>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <div className="num">{m.direction === "below" ? "<" : ">"}{m.inclusive ? "=" : ""} {price(m.strike, m.asset)}</div>
                        <div className={cn("text-[11px] num", dist === null ? "text-ink-3" : dist < 0 ? "text-loss" : "text-gain")}>{dist === null ? "" : `${dist > 0 ? "+" : ""}${(dist * 100).toFixed(1)}% vs spot`}</div>
                      </Td>
                      <Td>
                        <div>{timeLeft(m.endTs)}</div>
                        <div className="text-[11px] text-ink-3">{utcDate(m.endTs)}</div>
                      </Td>
                      <Td className="text-right num">{(st.price * 100).toFixed(1)}¢</Td>
                      <Td className="text-right num">{((1 - st.price) * 100).toFixed(1)}¢</Td>
                      <Td className="text-right num">{usd(m.poolValueUsd, { decimals: 0 })}</Td>
                      <Td>
                        <div className="flex flex-col items-start gap-1">
                          <TermsPill source={m.termsSource} />
                          <span className="text-[11px] text-ink-3">{m.settlement === "at-expiry" ? "at expiry" : m.settlement === "touch" ? "touch / by" : "unspecified"}</span>
                        </div>
                      </Td>
                      <Td className="text-right">
                        <div className="flex flex-col items-end gap-1">
                          <Button size="sm" onClick={() => setTrade({ m, side: pSide ?? undefined })}>{pSide ? `Hedge · ${pSide.toUpperCase()}` : "Trade"}</Button>
                          {pSide && <span className="text-[10.5px] text-ink-3">protects your {pos!.side}</span>}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <TradeDialog open={!!trade} onOpenChange={(o) => !o && setTrade(null)} market={trade?.m ?? null} defaultSide={trade?.side} />
    </AppShell>
  );
}

export default function MarketsPage() {
  return (
    <React.Suspense fallback={null}>
      <MarketsInner />
    </React.Suspense>
  );
}
