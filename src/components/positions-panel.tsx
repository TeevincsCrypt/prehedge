"use client";
import * as React from "react";
import Link from "next/link";
import { CandlestickChart, CheckCircle2, ChevronDown, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { AssetMark, Button, Empty, Hint, Panel, PanelHeader, Pill, Skeleton, Td, Th } from "@/components/ui";
import { PositionForm } from "@/components/position-form";
import { explorerAccount, IS_MAINNET } from "@/lib/config";
import { usePrices } from "@/lib/hooks";
import { useAppStore, useHydrated } from "@/lib/store";
import { cn, num, pct, price, usd } from "@/lib/format";
import { adverseScenarios, collateral, liquidationPrice, perpPnl, type PerpPosition } from "@/lib/risk/perp";
import type { LivePerpPosition } from "@/lib/perps/hooks";

/**
 * Every perp position the app knows about, in one table:
 *  - Jupiter Perps positions read on-chain (verified; can be closed here),
 *  - positions the user declared manually (held on another venue; editable).
 * Each row expands to an adverse-move stress table.
 */
export function PositionsPanel({
  live,
  liveAsPerp,
  loading,
  connected,
  onClose,
}: {
  live: LivePerpPosition[];
  liveAsPerp: PerpPosition[];
  loading: boolean;
  connected: boolean;
  onClose: (p: LivePerpPosition) => void;
}) {
  const hydrated = useHydrated();
  const manual = useAppStore((s) => s.positions);
  const remove = useAppStore((s) => s.removePosition);
  const { prices } = usePrices();
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PerpPosition | null>(null);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const manualRows = hydrated ? manual : [];
  const empty = live.length === 0 && manualRows.length === 0;
  const toggle = (id: string) => setExpanded((e) => (e === id ? null : id));

  return (
    <Panel className="overflow-hidden">
      <PanelHeader
        title="Your positions"
        subtitle={IS_MAINNET ? "Jupiter positions are read on-chain (verified). Add positions you hold elsewhere manually." : "Declared positions (perps trading is mainnet-only). PRE-HEDGE computes their downside and matching protection."}
        right={
          <div className="flex items-center gap-1">
            {manualRows.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Remove all ${manualRows.length} manual positions? (Only removes them from PRE-HEDGE; nothing on-chain changes.)`)) manualRows.forEach((p) => remove(p.id)); }}>
                Remove all manual
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-3.5 w-3.5" /> Add manual</Button>
          </div>
        }
      />
      {IS_MAINNET && connected && loading && live.length === 0 ? (
        <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
      ) : empty ? (
        <Empty
          icon={CandlestickChart}
          title="No open positions"
          body={IS_MAINNET ? (connected ? "Positions you open here (or on jup.ag with the same wallet) show up automatically, verified on-chain. Holding a perp elsewhere? Add it manually." : "Connect a wallet to see your Jupiter positions, or add a position you hold elsewhere manually.") : "Add the perp position you want to protect."}
        />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead className="border-y border-line bg-panel-2/60">
              <tr>
                <Th>Market</Th><Th>Side</Th><Th className="text-right">Size</Th><Th className="text-right">Collateral</Th><Th className="text-right">Entry / mark</Th>
                <Th className="text-right">P&amp;L <Hint text="Jupiter positions: unrealised P&L at Jupiter's oracle price minus the borrow fee accrued so far (the close fee is charged on close). Manual positions: linear P&L on notional, fees ignored." /></Th>
                <Th className="text-right">Liq. price</Th><Th />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {live.map((p) => {
                const pp = liveAsPerp.find((x) => x.id === p.address);
                const pnlAfter = p.view ? p.view.pnl - p.view.borrowFee : null;
                return (
                  <React.Fragment key={p.address}>
                    <tr>
                      <Td>
                        <MarketCell asset={p.asset} open={expanded === p.address} onToggle={() => toggle(p.address)}>
                          <a href={explorerAccount(p.address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-gain hover:underline"><CheckCircle2 className="h-3 w-3" /> Verified on-chain</a>
                        </MarketCell>
                      </Td>
                      <Td><Pill tone={p.side === "long" ? "gain" : "loss"}>{p.side.toUpperCase()} {p.view && Number.isFinite(p.view.leverage) ? `${num(p.view.leverage, 1)}x` : ""}</Pill></Td>
                      <Td className="text-right num">{usd(p.position.sizeUsd)}</Td>
                      <Td className="text-right num">{usd(p.position.collateralUsd)}{p.collateral === "USDT" && p.side === "short" ? <span className="ml-1 text-[10px] text-ink-3">USDT</span> : null}</Td>
                      <Td className="text-right num">{price(p.position.entryPrice, p.asset)}<div className="text-[11px] text-ink-3">{p.mark ? price(p.mark, p.asset) : "—"}</div></Td>
                      <Td className={cn("text-right num font-medium", pnlAfter === null ? "" : pnlAfter < 0 ? "text-loss" : "text-gain")}>
                        {pnlAfter === null ? "—" : usd(pnlAfter, { sign: true })}
                        {p.view && <div className="text-[11px] font-normal text-ink-3" title={`Borrow fee accrued ${usd(p.view.borrowFee)} (included) · close fee ${usd(p.view.closeFee)} (charged on close)`}>fees {usd(p.view.borrowFee + p.view.closeFee)}</div>}
                      </Td>
                      <Td className="text-right num text-loss">{p.view?.liquidationPrice ? price(p.view.liquidationPrice, p.asset) : "—"}</Td>
                      <Td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <ProtectLink asset={p.asset} side={p.side} />
                          <Button size="sm" variant="ghost" className="px-2.5" onClick={() => onClose(p)}>Close</Button>
                        </div>
                      </Td>
                    </tr>
                    {expanded === p.address && pp && <ScenarioRow p={pp} spot={p.mark} />}
                  </React.Fragment>
                );
              })}
              {manualRows.map((p) => {
                const spot = prices[p.asset]?.price ?? null;
                const pnl = spot ? perpPnl(p, spot) : null;
                const liq = liquidationPrice(p);
                return (
                  <React.Fragment key={p.id}>
                    <tr>
                      <Td>
                        <MarketCell asset={p.asset} open={expanded === p.id} onToggle={() => toggle(p.id)}>
                          <span className="text-[11px] text-ink-3">Manual · self-declared</span>
                        </MarketCell>
                      </Td>
                      <Td><Pill tone={p.side === "long" ? "gain" : "loss"}>{p.side.toUpperCase()} {num(p.leverage, 1)}x</Pill></Td>
                      <Td className="text-right num">{usd(p.sizeUsd)}</Td>
                      <Td className="text-right num">{usd(collateral(p))}</Td>
                      <Td className="text-right num">{price(p.entryPrice, p.asset)}<div className="text-[11px] text-ink-3">{spot ? price(spot, p.asset) : "—"}</div></Td>
                      <Td className={cn("text-right num font-medium", pnl === null ? "" : pnl < 0 ? "text-loss" : "text-gain")}>{pnl === null ? "—" : usd(pnl, { sign: true })}</Td>
                      <Td className="text-right num text-loss">{price(liq.price, p.asset)}{liq.estimated && <div className="text-[11px] font-normal text-ink-3">estimated</div>}</Td>
                      <Td className="text-right">
                        <div className="flex justify-end gap-1">
                          <ProtectLink asset={p.asset} side={p.side} />
                          <Button size="sm" variant="ghost" className="px-2.5" onClick={() => { setEditing(p); setFormOpen(true); }} aria-label="Edit position"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" className="px-2.5" onClick={() => remove(p.id)} aria-label="Remove position"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </Td>
                    </tr>
                    {expanded === p.id && <ScenarioRow p={p} spot={spot} />}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PositionForm open={formOpen} onOpenChange={setFormOpen} editing={editing} />
    </Panel>
  );
}

function MarketCell({ asset, open, onToggle, children }: { asset: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <button onClick={onToggle} className="rounded-full p-1 text-ink-3 hover:bg-white/60 hover:text-ink" aria-expanded={open} aria-label="Show stress scenarios" title="Stress scenarios">
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>
      <AssetMark asset={asset} size={26} />
      <div>
        <div className="font-medium text-ink">{asset}-PERP</div>
        {children}
      </div>
    </div>
  );
}

function ProtectLink({ asset, side }: { asset: string; side: string }) {
  return (
    <Link href={`/app/markets?asset=${asset}`} title={`Find protection for this ${asset} ${side}`}>
      <Button size="sm" variant="secondary" className="px-2.5" aria-label="Protect"><ShieldCheck className="h-3.5 w-3.5" /></Button>
    </Link>
  );
}

function ScenarioRow({ p, spot }: { p: PerpPosition; spot: number | null }) {
  const rows = spot ? adverseScenarios(p, spot) : [];
  return (
    <tr className="bg-panel-2/50">
      <td colSpan={8} className="px-4 py-3">
        {rows.length === 0 ? (
          <span className="text-[12px] text-ink-3">No price available.</span>
        ) : (
          <>
            <div className="mb-1.5 text-[12px] font-medium text-ink-2">If {p.asset} moves against this {p.side}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {rows.map((r) => (
                <div key={r.movePct} className="glass-soft rounded-[12px] px-3 py-2 text-[12px]">
                  <div className="text-ink-3 num">{pct(r.movePct, 0, true)} · {price(r.price, p.asset)}</div>
                  <div className="font-semibold text-loss num">{usd(r.pnl, { sign: true })}</div>
                  <div className="text-[11px] text-ink-3">{r.liquidated ? <span className="text-loss">liquidated</span> : `${pct(r.roe, 0, true)} on margin`}</div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-3">Linear P&amp;L on notional; fees and funding ignored; loss capped at collateral after liquidation.</p>
          </>
        )}
      </td>
    </tr>
  );
}
