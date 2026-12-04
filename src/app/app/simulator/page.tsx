"use client";
import * as React from "react";
import { FlaskConical, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Empty, Field, Hint, Input, Notice, Panel, PanelHeader, Pill, Segmented, Skeleton, Td, Th } from "@/components/ui";
import { PayoffChart, ChartLegend } from "@/components/payoff-chart";
import { ExampleButton } from "@/components/common";
import { COLLATERAL_SYMBOL, IS_MAINNET } from "@/lib/config";
import Link from "next/link";
import { PositionForm } from "@/components/position-form";
import { usePortfolio } from "@/lib/portfolio";
import { useHydrated } from "@/lib/store";
import { combinedAt, priceGrid, protectiveSide, type HedgeLeg } from "@/lib/risk/hedge";
import { isLiquidated, liquidationPrice, stopTriggered } from "@/lib/risk/perp";
import { quoteSwap } from "@/lib/pmamm/quote";
import { cn, pct, price, usd } from "@/lib/format";
import type { Asset } from "@/lib/markets/parse";

const PRESETS = [
  { key: "normal", label: "Normal market", move: 0.0 },
  { key: "moderate", label: "Moderate correction", move: 0.07 },
  { key: "major", label: "Major correction", move: 0.15 },
  { key: "crash", label: "Flash crash", move: 0.3 },
] as const;

type Override = "auto" | "pays" | "does-not-pay";
interface Hypo { id: string; marketPda: string; amount: number }

export default function SimulatorPage() {
  const hydrated = useHydrated();
  const pf = usePortfolio();
  const assets = Array.from(new Set(pf.positions.map((p) => p.asset)));
  const [asset, setAsset] = React.useState<Asset | null>(null);
  const a = asset && assets.includes(asset) ? asset : assets[0];
  const positions = pf.positions.filter((p) => p.asset === a);
  const spot = a ? pf.prices[a]?.price ?? null : null;
  const side = positions[0]?.side ?? "long";
  const adverse = side === "long" ? -1 : 1;

  const [move, setMove] = React.useState(-0.15); // signed fraction vs spot
  const [override, setOverride] = React.useState<Override>("auto");
  const [useOwned, setUseOwned] = React.useState(true);
  const [useRec, setUseRec] = React.useState(true);
  const [hypos, setHypos] = React.useState<Hypo[]>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [newMkt, setNewMkt] = React.useState("");
  const [newAmt, setNewAmt] = React.useState("25");
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (!touched.current) setMove(adverse * 0.15);
  }, [adverse]);

  const owned = pf.legs.filter((l) => l.terms.asset === a);
  const topRec = pf.recommendations.find((r) => r.position.asset === a)?.rec;

  const hypoLegs: (HedgeLeg & { hypothetical: true })[] = React.useMemo(() => {
    const out: (HedgeLeg & { hypothetical: true })[] = [];
    for (const h of hypos) {
      const m = pf.hedge.find((x) => x.pda === h.marketPda);
      if (!m) continue;
      const s = protectiveSide(side, m.direction);
      try {
        const q = quoteSwap(m.snapshot, s === "yes" ? "usdcToYes" : "usdcToNo", Math.round(h.amount * 1e6));
        out.push({ marketPda: m.pda, marketName: m.name, side: s, tokens: q.out / 1e6, cost: h.amount, terms: { asset: m.asset, direction: m.direction, strike: m.strike, inclusive: m.inclusive }, expiryTs: m.endTs, hypothetical: true });
      } catch {
        /* market no longer quotable */
      }
    }
    return out;
  }, [hypos, pf.hedge, side]);

  const recLeg: HedgeLeg | null = topRec
    ? { marketPda: topRec.market.pda, marketName: topRec.market.name, side: topRec.side, tokens: topRec.tokens, cost: topRec.cost, terms: { asset: topRec.market.asset, direction: topRec.market.direction, strike: topRec.market.strike, inclusive: topRec.market.inclusive }, expiryTs: topRec.market.endTs }
    : null;

  const legs: HedgeLeg[] = [...(useOwned ? owned : []), ...(useRec && recLeg ? [recLeg] : []), ...hypoLegs];
  const simPrice = spot ? spot * (1 + move) : null;
  const ovr = override === "auto" ? undefined : override;
  const pt = simPrice ? combinedAt(positions, legs, simPrice, ovr) : null;
  const liq = positions[0] ? liquidationPrice(positions[0]).price : null;

  const data = React.useMemo(() => {
    if (!spot) return [];
    return priceGrid(spot, 0.4, 160, legs.map((l) => l.terms.strike)).map((px) => {
      const c = combinedAt(positions, legs, px, ovr);
      return { price: px, unhedged: c.perp, hedged: c.combined };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot, JSON.stringify(legs), JSON.stringify(positions), ovr]);

  if (!hydrated) return <AppShell title="Hedge Simulator"><Skeleton className="h-64" /></AppShell>;

  if (!a || !spot)
    return (
      <AppShell title="Hedge Simulator" subtitle="Move the price. Watch the protection work.">
        <Panel>
          <Empty
            icon={FlaskConical}
            title={IS_MAINNET ? "Open a position to simulate" : "Add a position to simulate"}
            body={IS_MAINNET ? "The simulator replays your on-chain Jupiter positions against live prices and real pm-AMM hedge payouts. Open a perp on the Trade page first." : "The simulator replays your declared perp exposure against live Pyth prices and real pm-AMM hedge payouts."}
            action={IS_MAINNET ? <Link href="/app/trade"><Button><Plus className="h-4 w-4" /> Open a perp</Button></Link> : <div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Add position</Button><ExampleButton /></div>}
          />
        </Panel>
        {!IS_MAINNET && <PositionForm open={formOpen} onOpenChange={setFormOpen} />}
      </AppShell>
    );

  const liquidated = simPrice ? positions.some((p) => isLiquidated(p, simPrice)) : false;
  const stopped = simPrice ? positions.some((p) => stopTriggered(p, simPrice)) : false;
  const diff = pt ? pt.combined - pt.perp : 0;
  const fill = ((move + 0.4) / 0.8) * 100;

  return (
    <AppShell title="Hedge Simulator" subtitle="What-if analysis at hedge expiry · deterministic maths · live Pyth spot">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel>
            <div className="flex flex-wrap items-center gap-3 p-5 pb-2">
              <AssetMark asset={a} size={34} />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] text-ink-3">Simulated {a} price at expiry</div>
                <div className="flex items-baseline gap-2">
                  <span className="text-[32px] font-semibold tracking-[-0.02em] num">{price(simPrice, a)}</span>
                  <Pill tone={move < 0 ? "loss" : move > 0 ? "gain" : "neutral"}>{pct(move, 1, true)} vs spot {price(spot, a)}</Pill>
                </div>
              </div>
              {assets.length > 1 && <Segmented size="sm" value={a} onChange={(v) => setAsset(v as Asset)} options={assets.map((x) => ({ value: x, label: x }))} />}
            </div>
            <div className="px-5">
              <input
                type="range"
                min={-40}
                max={40}
                step={0.5}
                value={move * 100}
                onChange={(e) => { touched.current = true; setMove(Number(e.target.value) / 100); }}
                className="ph-range w-full"
                style={{ ["--fill" as string]: `${fill}%` }}
                aria-label={`Simulated ${a} price`}
              />
              <div className="mt-1 flex justify-between text-[11px] text-ink-3 num"><span>−40%</span><span>spot</span><span>+40%</span></div>
              <div className="mt-3 flex flex-wrap gap-2">
                {PRESETS.map((p) => {
                  const m = adverse * p.move;
                  const active = Math.abs(move - m) < 1e-9;
                  return (
                    <button key={p.key} onClick={() => { touched.current = true; setMove(m); }} className={cn("rounded-[10px] border px-3 py-1.5 text-[12.5px] font-medium", active ? "border-brand bg-brand-50 text-brand-600" : "border-line text-ink-2 hover:border-line-2")}>
                      {p.label} <span className="text-ink-3 num">{p.move === 0 ? "0%" : pct(m, 0, true)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="px-3 pb-4 pt-3">
              <PayoffChart data={data} asset={a} current={spot} marker={simPrice ?? undefined} liquidation={liq} strikes={legs.map((l) => l.terms.strike)} height={320} showHedged={legs.length > 0} />
              <div className="px-2"><ChartLegend showHedged={legs.length > 0} /></div>
            </div>
          </Panel>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi label="Perp P&L" value={usd(pt?.perp, { sign: true })} tone={pt && pt.perp < 0 ? "loss" : "gain"} sub={liquidated ? "Liquidated — loss capped at collateral" : stopped ? "Stopped out at your stop-loss" : `${positions.length} position${positions.length > 1 ? "s" : ""} · manual`} badge={liquidated ? <Pill tone="loss">Liquidated</Pill> : stopped ? <Pill tone="warn">Stopped</Pill> : null} />
            <Kpi label="Hedge payout" value={usd(pt?.hedgePayout)} tone={pt && pt.hedgePayout > 0 ? "gain" : undefined} sub={override === "auto" ? "per each market's terms" : override === "pays" ? "forced: markets pay" : "forced: markets do NOT pay"} />
            <Kpi label="Hedge cost" value={usd(pt ? -pt.hedgeCost : null)} tone={pt && pt.hedgeCost > 0 ? "loss" : undefined} sub="premium paid (max loss on hedges)" />
            <Kpi label="Combined P&L" value={usd(pt?.combined, { sign: true })} tone={pt && pt.combined < 0 ? "loss" : "gain"} strong sub={`${diff >= 0 ? "+" : ""}${usd(diff)} vs. unprotected`} />
            <Kpi label="Remaining exposure" value={usd(pt ? -Math.max(0, -pt.combined) : null)} tone={pt && pt.combined < 0 ? "loss" : undefined} sub="loss left after protection" />
            <Kpi label="Coverage ratio" value={pt?.coverage === null || pt?.coverage === undefined ? "—" : pct(Math.max(0, pt.coverage), 0)} tone="brand" sub="net hedge ÷ perp loss" />
          </div>
        </div>

        <div className="space-y-4">
          <Panel>
            <PanelHeader title="Resolution scenario" subtitle="Model basis risk explicitly" />
            <div className="space-y-3 p-5">
              <Segmented value={override} onChange={setOverride} className="w-full" options={[{ value: "auto", label: "Per terms" }, { value: "pays", label: "Pays" }, { value: "does-not-pay", label: "Doesn't pay" }]} />
              <p className="text-[12px] leading-relaxed text-ink-3">
                “Per terms” settles each leg on the simulated price. Force “Doesn&apos;t pay” to see the <b className="text-ink-2">basis risk</b>: the market can resolve NO even when you lose money (different expiry, touch vs. close, resolver decision).
              </p>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Protection legs" subtitle={`${legs.length} active in this simulation`} />
            <div className="space-y-2.5 p-5">
              <LegToggle on={useOwned} onChange={setUseOwned} icon={ShieldCheck} title={`On-chain protection (${owned.length})`} body={owned.length ? owned.map((l) => `${l.side.toUpperCase()} ${l.tokens.toFixed(2)} · ${l.marketName}`).join("\n") : "No outcome tokens for this asset in your wallet yet."} tone="gain" disabled={!owned.length} />
              <LegToggle on={useRec} onChange={setUseRec} icon={Sparkles} title="Engine recommendation" body={recLeg ? `${recLeg.side.toUpperCase()} ${recLeg.tokens.toFixed(2)} tokens for ${usd(recLeg.cost)} · ${recLeg.marketName}` : "No recommendation for this position."} tone="brand" disabled={!recLeg} />
              {hypoLegs.map((h) => (
                <div key={h.marketPda + h.cost} className="flex items-start gap-2 rounded-[12px] border border-dashed border-line-2 p-3 text-[12px]">
                  <FlaskConical className="mt-0.5 h-4 w-4 text-violet" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">Hypothetical · {h.side.toUpperCase()} {h.tokens.toFixed(2)} for {usd(h.cost)}</div>
                    <div className="truncate text-ink-3">{h.marketName}</div>
                  </div>
                  <button aria-label="Remove hypothetical leg" onClick={() => setHypos((x) => x.filter((y) => !(y.marketPda === h.marketPda && y.amount === h.cost)))} className="text-ink-3 hover:text-loss"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              <div className="rounded-[12px] bg-panel-2 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">Model a purchase <Hint text="Quoted exactly against the live pool (fee + impact). Nothing is traded; shown as hypothetical." /></div>
                <select value={newMkt} onChange={(e) => setNewMkt(e.target.value)} className="mb-2 h-9 w-full rounded-[10px] border border-line bg-panel px-2 text-[12.5px]" aria-label="Market to model">
                  <option value="">Choose a live {a} market…</option>
                  {pf.hedge.filter((m) => m.asset === a).sort((x, y) => x.strike - y.strike).map((m) => (
                    <option key={m.pda} value={m.pda}>{m.direction === "below" ? "<" : ">"} {price(m.strike, a)} · {m.name.slice(0, 46)}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <Input value={newAmt} onChange={(e) => setNewAmt(e.target.value.replace(/[^\d.]/g, ""))} prefix="$" className="h-9 flex-1" aria-label="Amount to model" />
                  <Button size="sm" className="h-9" disabled={!newMkt || !(Number(newAmt) > 0)} onClick={() => setHypos((x) => [...x, { id: crypto.randomUUID(), marketPda: newMkt, amount: Number(newAmt) }])}>Add</Button>
                </div>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Scenario table" subtitle="Same legs, preset moves" />
            <div className="overflow-x-auto pb-3 pt-2">
              <table className="w-full">
                <thead className="border-y border-line bg-panel-2/60"><tr><Th>{a}</Th><Th className="text-right">Unhedged</Th><Th className="text-right">Hedged</Th></tr></thead>
                <tbody className="divide-y divide-line">
                  {PRESETS.map((p) => {
                    const px = spot * (1 + adverse * p.move);
                    const c = combinedAt(positions, legs, px, ovr);
                    return (
                      <tr key={p.key}>
                        <Td className="num">{price(px, a)} <span className="text-[11px] text-ink-3">{p.move === 0 ? "" : pct(adverse * p.move, 0, true)}</span></Td>
                        <Td className={cn("text-right num", c.perp < 0 ? "text-loss" : "text-gain")}>{usd(c.perp, { sign: true })}</Td>
                        <Td className={cn("text-right font-medium num", c.combined < 0 ? "text-loss" : "text-gain")}>{usd(c.combined, { sign: true })}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </div>
      <Notice tone="neutral" className="mt-4">
        Simulation at hedge expiry. Outcome tokens pay 1 {COLLATERAL_SYMBOL} each if their side wins (digital payout); perp P&L is linear on notional, capped at collateral after liquidation, ignoring funding and fees. Legs with no recorded cost use their current mark value as cost. Prediction-market positions are not insurance and can lose their entire premium.
      </Notice>
    </AppShell>
  );
}

function Kpi({ label, value, tone, sub, strong, badge }: { label: string; value: string; tone?: "gain" | "loss" | "brand"; sub?: string; strong?: boolean; badge?: React.ReactNode }) {
  return (
    <Panel className={cn("p-4", strong && "ring-2 ring-brand-100")}>
      <div className="flex items-center justify-between gap-2 text-[12px] text-ink-3">{label}{badge}</div>
      <div className={cn("mt-1.5 text-[22px] font-semibold tracking-[-0.02em] num", tone === "gain" && "text-gain", tone === "loss" && "text-loss", tone === "brand" && "text-brand-600")}>{value}</div>
      {sub && <div className="mt-1 text-[11.5px] text-ink-3">{sub}</div>}
    </Panel>
  );
}

function LegToggle({ on, onChange, icon: Icon, title, body, tone, disabled }: { on: boolean; onChange: (v: boolean) => void; icon: React.ElementType; title: string; body: string; tone: "gain" | "brand"; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer gap-2.5 rounded-[12px] border p-3 text-[12px]", on && !disabled ? "border-brand-100 bg-brand-50/40" : "border-line", disabled && "cursor-not-allowed opacity-60")}>
      <input type="checkbox" checked={on && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-[var(--brand)]" />
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "gain" ? "text-gain" : "text-brand")} />
      <span className="min-w-0">
        <span className="block font-medium text-ink">{title}</span>
        <span className="block whitespace-pre-line text-ink-3">{body}</span>
      </span>
    </label>
  );
}


