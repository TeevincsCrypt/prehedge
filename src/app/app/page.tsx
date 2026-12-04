"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowRight, Briefcase, CircleDollarSign, ExternalLink, Layers, Plus, ShieldCheck, TrendingDown, Sparkles } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Empty, Gauge, Panel, PanelHeader, Pill, Progress, Segmented, Skeleton, Stat, Td, Th } from "@/components/ui";
import { usePortfolio } from "@/lib/portfolio";
import { pct, price, shortAddr, usd, ago } from "@/lib/format";
import { StatusPill, ExampleButton } from "@/components/common";
import { PayoffChart, ChartLegend } from "@/components/payoff-chart";
import { combinedAt, priceGrid } from "@/lib/risk/hedge";
import { liquidationPrice } from "@/lib/risk/perp";
import { RecCard } from "@/components/recommendation";
import { EngineSettingsButton } from "@/components/engine-settings";
import { TradeDialog } from "@/components/trade-dialog";
import { PositionForm } from "@/components/position-form";
import { useAppStore, useHydrated } from "@/lib/store";
import { explorerTx, IS_MAINNET } from "@/lib/config";
import type { Asset } from "@/lib/markets/parse";
import type { Recommendation } from "@/lib/risk/engine";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Overview() {
  const hydrated = useHydrated();
  const pf = usePortfolio();
  const activity = useAppStore((s) => s.activity);
  const [trade, setTrade] = React.useState<Recommendation | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);
  const assets = pf.byAsset.filter((a) => a.positions.length);
  const [asset, setAsset] = React.useState<Asset | null>(null);
  const focus = assets.find((a) => a.asset === asset) ?? assets[0];
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const chart = React.useMemo(() => {
    if (!focus?.spot) return null;
    const strikes = focus.legs.map((l) => l.terms.strike);
    return priceGrid(focus.spot, 0.3, 140, strikes).map((px) => {
      const c = combinedAt(focus.positions, focus.legs, px);
      return { price: px, unhedged: c.perp, hedged: c.combined };
    });
  }, [focus]);

  const minLiqDist = React.useMemo(() => {
    let best: number | null = null;
    for (const p of pf.positions) {
      const s = pf.prices[p.asset]?.price;
      const l = liquidationPrice(p).price;
      if (!s || l === null) continue;
      const d = p.side === "long" ? (s - l) / s : (l - s) / s;
      best = best === null ? d : Math.min(best, d);
    }
    return best;
  }, [pf.positions, pf.prices]);

  if (!hydrated) return <AppShell title="Overview"><Skeleton className="h-40 w-full" /></AppShell>;

  return (
    <AppShell
      title={`${greeting()}, trader`}
      subtitle={today}
      actions={
        IS_MAINNET ? (
          <Link href="/app/trade" className="hidden sm:inline-flex"><Button variant="secondary"><Plus className="h-4 w-4" /> Open a perp</Button></Link>
        ) : (
          <Button variant="secondary" className="hidden sm:inline-flex" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Add position
          </Button>
        )
      }
    >
      {/* KPI strip */}
      <Panel className="grid grid-cols-2 divide-line md:grid-cols-[repeat(4,minmax(0,1fr))_220px] md:divide-x">
        <Stat icon={Briefcase} label="Perp exposure" value={usd(pf.totals.notional, { decimals: 0 })} foot={<>{pf.chainPositions.length > 0 && <Pill tone="gain">{pf.chainPositions.length} on-chain</Pill>}{pf.manualPositions.length > 0 && <Pill tone="neutral">{pf.manualPositions.length} manual</Pill>}{pf.positions.length === 0 && <span>No positions</span>}</>} hint="Sum of position notionals: Jupiter Perps positions read on-chain, plus any you declared manually." />
        <Stat
          icon={CircleDollarSign}
          tone="violet"
          label="Net P&L (now)"
          value={<span className={pf.totals.netNow < 0 ? "text-loss" : pf.totals.netNow > 0 ? "text-gain" : ""}>{usd(pf.totals.netNow, { sign: true })}</span>}
          foot={
            <span className="num">
              perps <span className={pf.totals.unrealized < 0 ? "text-loss" : "text-gain"}>{usd(pf.totals.unrealized, { sign: true })}</span> · hedges{" "}
              <span className={pf.totals.hedgePnl < 0 ? "text-loss" : "text-gain"}>{usd(pf.totals.hedgePnl, { sign: true })}</span>
            </span>
          }
          hint={`Perps marked at the live price, plus each hedge at its current value (1 per token if won, 0 if lost, otherwise its pm-AMM price) minus what you paid (read from your confirmed transactions).${pf.totals.unknownHedgeCost ? ` ${pf.totals.unknownHedgeCost} hedge position(s) were bought outside PRE-HEDGE, so their cost is unknown and taken as their current value.` : ""}`}
        />
        <Stat icon={TrendingDown} tone="loss" label="Modelled downside" value={<span className={pf.totals.lossAtStress > 0 ? "text-loss" : ""}>{usd(-pf.totals.lossAtStress)}</span>} foot={<span>at a {pct(pf.settings.stressMove, 0)} adverse move (or liquidation)</span>} hint="Loss if each asset moves against you by the stress amount, capped at collateral after liquidation." />
        <Stat icon={ShieldCheck} tone="gain" label="Protection payout" value={<span className={pf.totals.protectionPayout > 0 ? "text-gain" : ""}>{usd(pf.totals.protectionPayout)}</span>} foot={<span>{pf.holdings.filter((h) => h.status !== "lost").length} outcome position{pf.holdings.length === 1 ? "" : "s"} · cost {usd(pf.totals.protectionCost)}</span>} hint="Sum of outcome tokens held (each pays 1 mUSDC if its side wins). Read from your wallet on-chain." />
        <div className="col-span-2 flex items-center justify-center border-t border-line p-4 md:col-span-1 md:border-t-0">
          <Gauge value={pf.totals.coverage} label="Coverage at stress" sub={pf.totals.lossAtStress > 0 ? `${usd(pf.totals.hedgeAtStress, { decimals: 0 })} of ${usd(pf.totals.lossAtStress, { decimals: 0 })}` : "add a position"} />
        </div>
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel>
          <PanelHeader
            title="Protection profile"
            subtitle={focus ? `${focus.asset} P&L at expiry — with vs. without your on-chain protection` : "Your combined P&L across prices"}
            right={assets.length > 1 ? <Segmented size="sm" value={focus?.asset ?? "SOL"} onChange={(v) => setAsset(v as Asset)} options={assets.map((a) => ({ value: a.asset, label: a.asset }))} /> : focus ? <Pill tone="brand">{focus.asset}</Pill> : null}
          />
          {focus && chart ? (
            <div className="px-3 pb-4 pt-2">
              <div className="flex flex-wrap items-baseline gap-3 px-2">
                <span className="text-[28px] font-semibold tracking-[-0.02em] num">{price(focus.spot, focus.asset)}</span>
                <span className="text-[12px] text-ink-3">Pyth {focus.asset}/USD</span>
                {focus.coverageAtStress !== null && <Pill tone={focus.coverageAtStress > 0 ? "gain" : "neutral"}>{pct(focus.coverageAtStress, 0)} covered at stress</Pill>}
              </div>
              <PayoffChart data={chart} asset={focus.asset} current={focus.spot ?? undefined} liquidation={liquidationPrice(focus.positions[0]).price} strikes={focus.legs.map((l) => l.terms.strike)} height={280} showHedged={focus.legs.length > 0} />
              <div className="flex flex-wrap items-center justify-between gap-2 px-2">
                <ChartLegend showHedged={focus.legs.length > 0} />
                <Link href="/app/simulator" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-600 hover:underline">
                  Open simulator <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <Empty
              icon={Layers}
              title="No exposure yet"
              body={IS_MAINNET ? "Open a perp on the Trade page (Jupiter Perpetuals). Your on-chain positions appear here with their risk profile and matching pm-AMM protection." : "Declare a perpetual position to see its risk profile and matching pm-AMM protection."}
              action={
                IS_MAINNET ? (
                  <Link href="/app/trade"><Button><Plus className="h-4 w-4" /> Open a perp</Button></Link>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" /> Add position</Button>
                    <ExampleButton />
                  </div>
                )
              }
            />
          )}
        </Panel>

        <Panel className="flex flex-col">
          <PanelHeader title="Risk distribution" subtitle={`${pf.positions.length} declared position${pf.positions.length === 1 ? "" : "s"}`} />
          <div className="flex-1 space-y-4 px-5 py-4">
            {pf.byAsset.length === 0 && <p className="text-[12.5px] text-ink-3">Nothing to show yet.</p>}
            {pf.byAsset.map((a) => {
              const share = pf.totals.notional > 0 ? a.notional / pf.totals.notional : 0;
              return (
                <div key={a.asset}>
                  <div className="mb-1.5 flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 font-medium"><AssetMark asset={a.asset} size={20} /> {a.asset}</span>
                    <span className="text-ink-3 num">{usd(a.notional, { decimals: 0 })} · {pct(share, 0)}</span>
                  </div>
                  <Progress value={share} />
                  <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-ink-3 num">
                    <span>covered {a.coverageAtStress === null ? "—" : pct(a.coverageAtStress, 0)}</span>
                    <span>stress loss <span className="text-loss">{usd(-a.lossAtStress, { decimals: 0 })}</span></span>
                  </div>
                  <div className="mt-1 flex items-center justify-between rounded-[10px] bg-panel-2 px-2.5 py-1.5 text-[11.5px] text-ink-3 num">
                    <span>now: perp <span className={a.now.perp < 0 ? "text-loss" : "text-gain"}>{usd(a.now.perp, { sign: true })}</span> · hedge <span className={a.now.hedge < 0 ? "text-loss" : "text-gain"}>{usd(a.now.hedge, { sign: true })}</span></span>
                    <span className="font-semibold">net <span className={a.now.net < 0 ? "text-loss" : "text-gain"}>{usd(a.now.net, { sign: true })}</span></span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 divide-x divide-line border-t border-line">
            <div className="p-4">
              <div className="text-[20px] font-semibold num">{minLiqDist === null ? "—" : pct(minLiqDist)}</div>
              <div className="text-[11.5px] text-ink-3">Closest to liquidation</div>
            </div>
            <div className="p-4">
              <div className="text-[20px] font-semibold num">{pf.marketsData ? pf.hedge.length : "…"}</div>
              <div className="text-[11.5px] text-ink-3">Live hedge markets</div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Recommended protection" subtitle="Smart Hedge Engine · exact pm-AMM quotes" right={<div className="flex items-center gap-1"><EngineSettingsButton /><Link href="/app/markets" className="px-2 text-[12px] text-ink-3 hover:text-ink">View all</Link></div>} />
          <div className="space-y-3 p-4">
            {pf.marketsLoading && <Skeleton className="h-28 w-full" />}
            {!pf.marketsLoading && pf.positions.length === 0 && <p className="px-1 text-[12.5px] text-ink-3">Add a position to get hedge recommendations.</p>}
            {!pf.marketsLoading && pf.positions.length > 0 && pf.recommendations.length === 0 && (
              <Empty icon={Sparkles} title="No suitable market right now" body="No live pm-AMM market pays on your adverse move within the liquidity and price-impact limits. PRE-HEDGE won't invent one." />
            )}
            {pf.recommendations.slice(0, 3).map(({ rec, position }) => (
              <RecCard key={rec.market.pda + position.id} rec={rec} position={position} compact onHedge={() => setTrade(rec)} />
            ))}
          </div>
        </Panel>

        <Panel className="min-w-0">
          <PanelHeader title="Recent activity" subtitle="Transactions submitted from PRE-HEDGE, verified on-chain" right={<Link href="/app/activity" className="inline-flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink">View all <ArrowRight className="h-3 w-3" /></Link>} />
          <div className="mt-2 overflow-x-auto">
            {activity.length === 0 ? (
              <Empty icon={ShieldCheck} title="No transactions yet" body="Your pm-AMM purchases and claims will show here with their Solana signatures." />
            ) : (
              <table className="w-full">
                <thead className="border-y border-line bg-panel-2/60"><tr><Th>Tx</Th><Th>Market</Th><Th>Side</Th><Th>Status</Th><Th className="text-right">Amount</Th><Th className="text-right">When</Th></tr></thead>
                <tbody className="divide-y divide-line">
                  {activity.slice(0, 6).map((a) => (
                    <tr key={a.signature}>
                      <Td><a href={explorerTx(a.signature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink-2 hover:text-brand-600 num">{shortAddr(a.signature, 4)} <ExternalLink className="h-3 w-3" /></a></Td>
                      <Td className="max-w-[260px] truncate">{a.marketName ?? "—"}</Td>
                      <Td>{a.side ? <Pill tone={a.side === "yes" ? "violet" : "neutral"}>{a.kind === "claim" ? "CLAIM" : a.side.toUpperCase()}</Pill> : "—"}</Td>
                      <Td><StatusPill status={a.status} /></Td>
                      <Td className="text-right num">{a.verified ? usd(a.verified.collateralDelta, { sign: true }) : a.quoted ? usd(-a.quoted.amountIn) : "—"}</Td>
                      <Td className="text-right text-ink-3">{ago(a.createdAt / 1000)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      </div>

      <TradeDialog open={!!trade} onOpenChange={(o) => !o && setTrade(null)} market={trade?.market ?? null} defaultSide={trade?.side} defaultAmount={trade?.cost} />
      {!IS_MAINNET && <PositionForm open={addOpen} onOpenChange={setAddOpen} />}
    </AppShell>
  );
}

