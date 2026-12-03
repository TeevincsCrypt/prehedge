"use client";
import * as React from "react";
import Link from "next/link";
import { CandlestickChart, CheckCircle2, Layers, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Empty, Field, Hint, Input, Notice, Panel, PanelHeader, Pill, Progress, Skeleton, Td, Th } from "@/components/ui";
import { PositionForm } from "@/components/position-form";
import { RecCard } from "@/components/recommendation";
import { TradeDialog } from "@/components/trade-dialog";
import { ExampleButton } from "@/components/common";
import { usePortfolio } from "@/lib/portfolio";
import { useAppStore, useHydrated } from "@/lib/store";
import { adverseScenarios, collateral, distanceToLiquidation, liquidationPrice, perpPnl, quantity, type PerpPosition } from "@/lib/risk/perp";
import { cn, num, pct, price, usd } from "@/lib/format";
import { explorerAccount, IS_MAINNET } from "@/lib/config";
import type { Recommendation } from "@/lib/risk/engine";

export default function ExposurePage() {
  const hydrated = useHydrated();
  const pf = usePortfolio();
  const remove = useAppStore((s) => s.removePosition);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PerpPosition | null>(null);
  const [trade, setTrade] = React.useState<Recommendation | null>(null);

  return (
    <AppShell
      title="My Exposure"
      subtitle="Your perp positions (verified from Jupiter, or declared manually), their downside and the protection that matches them"
      actions={
        <Button onClick={() => { setEditing(null); setFormOpen(true); }} className="hidden sm:inline-flex">
          <Plus className="h-4 w-4" /> Add position
        </Button>
      }
    >
      {!hydrated ? (
        <Skeleton className="h-64 w-full" />
      ) : pf.positions.length === 0 ? (
        <Panel>
          <Empty
            icon={Layers}
            title="Open or declare the position you want to protect"
            body={IS_MAINNET ? "Open a perp on the Trade page (Jupiter Perpetuals): it appears here automatically, verified on-chain. Or enter a position you hold elsewhere manually." : "Enter a perp position manually (asset, direction, size, entry, leverage). PRE-HEDGE computes the downside and finds live pm-AMM markets that pay when that downside happens."}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {IS_MAINNET && <Link href="/app/trade"><Button><CandlestickChart className="h-4 w-4" /> Trade perps</Button></Link>}
                <Button variant={IS_MAINNET ? "secondary" : "primary"} onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Add manually</Button>
                <ExampleButton />
              </div>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <div className="sm:hidden">
              <Button className="w-full" onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-4 w-4" /> Add position</Button>
            </div>
            {pf.positions.map((p) => {
              const recs = pf.recommendations.filter((r) => r.position.id === p.id).slice(0, 2);
              return (
                <PositionCard
                  key={p.id}
                  p={p}
                  spot={pf.prices[p.asset]?.price ?? null}
                  stale={!!pf.prices[p.asset]?.stale}
                  onEdit={() => { setEditing(p); setFormOpen(true); }}
                  onRemove={() => remove(p.id)}
                >
                  <div className="border-t border-line p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h4 className="text-[13.5px] font-semibold">Best available protection</h4>
                      <Link href={`/app/markets?asset=${p.asset}`} className="text-[12px] text-brand-600 hover:underline">All {p.asset} markets</Link>
                    </div>
                    {pf.marketsLoading ? (
                      <Skeleton className="h-24 w-full" />
                    ) : recs.length ? (
                      <div className="grid gap-3 lg:grid-cols-2">
                        {recs.map(({ rec }) => <RecCard key={rec.market.pda} rec={rec} position={p} onHedge={() => setTrade(rec)} />)}
                      </div>
                    ) : (
                      <Notice tone="neutral">No live pm-AMM market currently pays on a {p.side === "long" ? "fall" : "rise"} in {p.asset} within your spend and price-impact limits. PRE-HEDGE does not invent markets or liquidity.</Notice>
                    )}
                  </div>
                </PositionCard>
              );
            })}
          </div>
          <EngineSettings />
        </div>
      )}
      <PositionForm open={formOpen} onOpenChange={setFormOpen} editing={editing} />
      <TradeDialog open={!!trade} onOpenChange={(o) => !o && setTrade(null)} market={trade?.market ?? null} defaultSide={trade?.side} defaultAmount={trade?.cost} />
    </AppShell>
  );
}

function PositionCard({ p, spot, stale, onEdit, onRemove, children }: { p: PerpPosition; spot: number | null; stale: boolean; onEdit: () => void; onRemove: () => void; children?: React.ReactNode }) {
  const liq = liquidationPrice(p);
  const pnl = spot ? perpPnl(p, spot) : null;
  const dist = spot ? distanceToLiquidation(p, spot) : null;
  const rows = spot ? adverseScenarios(p, spot) : [];
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-3 p-5 pb-0">
        <AssetMark asset={p.asset} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[16px] font-semibold">{p.asset}-PERP</span>
            <Pill tone={p.side === "long" ? "gain" : "loss"}>{p.side.toUpperCase()} {num(p.leverage, 1)}x</Pill>
            {p.source === "jupiter" ? (
              <a href={p.account ? explorerAccount(p.account) : undefined} target="_blank" rel="noreferrer"><Pill tone="gain"><CheckCircle2 className="h-3 w-3" /> Jupiter · verified on-chain</Pill></a>
            ) : (
              <Pill tone="neutral">Manual · self-declared</Pill>
            )}
          </div>
          <div className="mt-0.5 text-[12px] text-ink-3">
            {p.source === "jupiter" ? `Opened ${new Date(p.createdAt).toLocaleString()} · read from your Jupiter Perps position account` : `Horizon ~${p.horizonDays ?? 7} days · added ${new Date(p.createdAt).toLocaleDateString()}`}
          </div>
        </div>
        <div className="flex gap-1">
          {p.source === "jupiter" ? (
            <Link href={`/app/trade?asset=${p.asset}`}><Button size="sm" variant="secondary"><CandlestickChart className="h-3.5 w-3.5" /> Manage</Button></Link>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit position"><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="sm" variant="ghost" onClick={onRemove} aria-label="Remove position"><Trash2 className="h-3.5 w-3.5" /></Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden px-5 pt-4 sm:grid-cols-3 lg:grid-cols-6">
        <M k="Notional" v={usd(p.sizeUsd, { decimals: 0 })} hint="Position size. P&L is linear on this amount." />
        <M k="Collateral" v={usd(collateral(p))} hint="Notional ÷ leverage: the most you can lose on the perp." />
        <M k={`Size (${p.asset})`} v={quantity(p).toFixed(4)} />
        <M k="Entry" v={price(p.entryPrice, p.asset)} />
        <M k={`Mark${stale ? " · stale" : ""}`} v={price(spot, p.asset)} />
        <M k="Unrealised P&L" v={pnl === null ? "—" : usd(pnl, { sign: true })} tone={pnl === null ? undefined : pnl < 0 ? "loss" : "gain"} sub={pnl === null ? undefined : `${pct(pnl / collateral(p), 1, true)} on margin`} />
      </div>

      <div className="px-5 py-4">
        <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
          <span className="flex items-center gap-1.5 text-ink-2">
            Liquidation {price(liq.price, p.asset)} {liq.estimated ? <Pill tone="warn">estimated</Pill> : p.source === "jupiter" ? <Pill tone="gain">from on-chain position</Pill> : <Pill>declared</Pill>}
          </span>
          <span className="text-ink-3 num">{dist === null ? "no price liquidation" : `${pct(dist)} away`}</span>
        </div>
        <Progress value={dist === null ? 1 : Math.min(1, Math.max(0, dist / 0.5))} tone={dist !== null && dist < 0.1 ? "loss" : dist !== null && dist < 0.2 ? "warn" : "gain"} />
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto px-2 pb-4">
          <table className="w-full">
            <thead className="border-y border-line bg-panel-2/60">
              <tr><Th>Scenario</Th><Th>{p.asset} price</Th><Th className="text-right">Perp P&L</Th><Th className="text-right">On margin</Th><Th className="text-right">State</Th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.movePct}>
                  <Td className="num">{pct(r.movePct, 0, true)}</Td>
                  <Td className="num">{price(r.price, p.asset)}</Td>
                  <Td className="text-right text-loss num">{usd(r.pnl, { sign: true })}</Td>
                  <Td className="text-right num">{pct(r.roe, 0, true)}</Td>
                  <Td className="text-right">{r.liquidated ? <Pill tone="loss">Liquidated</Pill> : p.stopLoss && (p.side === "long" ? r.price <= p.stopLoss : r.price >= p.stopLoss) ? <Pill tone="warn">Stopped out</Pill> : <Pill tone="neutral">Open</Pill>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 pt-2 text-[11px] text-ink-3">Linear P&L on notional; funding, fees and liquidation penalties ignored; stop-loss assumed filled at the stop (no gap).</p>
        </div>
      )}
      {children}
    </Panel>
  );
}

function M({ k, v, tone, sub, hint }: { k: string; v: string; tone?: "gain" | "loss"; sub?: string; hint?: string }) {
  return (
    <div className="bg-panel py-1.5 pr-3">
      <div className="flex items-center gap-1 text-[11.5px] text-ink-3">{k}{hint && <Hint text={hint} />}</div>
      <div className={cn("text-[16px] font-semibold num", tone === "gain" && "text-gain", tone === "loss" && "text-loss")}>{v}</div>
      {sub && <div className="text-[11px] text-ink-3 num">{sub}</div>}
    </div>
  );
}

function EngineSettings() {
  const s = useAppStore((x) => x.settings);
  const set = useAppStore((x) => x.setSettings);
  return (
    <Panel className="h-fit xl:sticky xl:top-4">
      <PanelHeader title={<span className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-ink-3" /> Hedge engine settings</span>} subtitle="Deterministic inputs — every number is reproducible" />
      <div className="space-y-4 p-5">
        <Field label={`Coverage target: ${Math.round(s.coverageTarget * 100)}%`} hint="Share of the stress-scenario loss the NET hedge payout (payout − cost) should offset.">
          <input type="range" min={10} max={100} step={5} value={s.coverageTarget * 100} onChange={(e) => set({ coverageTarget: Number(e.target.value) / 100 })} className="ph-range w-full" style={{ ["--fill" as string]: `${((s.coverageTarget * 100 - 10) / 90) * 100}%` }} aria-label="Coverage target" />
        </Field>
        <Field label={`Stress move: ${Math.round(s.stressMove * 100)}%`} hint="Adverse move used as the stress scenario (capped at your liquidation price).">
          <input type="range" min={5} max={40} step={1} value={s.stressMove * 100} onChange={(e) => set({ stressMove: Number(e.target.value) / 100 })} className="ph-range w-full" style={{ ["--fill" as string]: `${((s.stressMove * 100 - 5) / 35) * 100}%` }} aria-label="Stress move" />
        </Field>
        <Field label="Max spend per hedge" hint="Upper bound on the premium the engine will propose for a single market.">
          <Input inputMode="decimal" prefix="$" value={String(s.maxSpend)} onChange={(e) => { const v = Number(e.target.value.replace(/[^\d.]/g, "")); if (Number.isFinite(v)) set({ maxSpend: Math.max(1, Math.min(100000, v)) }); }} />
        </Field>
        <Notice tone="neutral">
          The engine sizes each leg with exact pm-AMM quotes (2% fee and price impact included), caps price impact at 12 pts, then ranks by coverage, payout multiple, proximity of the strike and the quality of the market&apos;s resolution terms. It never executes trades.
        </Notice>
      </div>
    </Panel>
  );
}
