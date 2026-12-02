"use client";
import * as React from "react";
import { AlertTriangle, ChevronDown, Info, ShieldAlert } from "lucide-react";
import { AssetMark, Button, Pill } from "@/components/ui";
import { cn, num, pct, price, timeLeft, usd } from "@/lib/format";
import type { Recommendation } from "@/lib/risk/engine";
import type { PerpPosition } from "@/lib/risk/perp";

export function RecCard({ rec, position, onHedge, compact }: { rec: Recommendation; position: PerpPosition; onHedge: () => void; compact?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const m = rec.market;
  const risks = rec.flags.filter((f) => f.level !== "info");
  return (
    <div className="rounded-[16px] border border-line bg-panel p-4">
      <div className="flex items-start gap-3">
        <AssetMark asset={m.asset} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13.5px] font-semibold text-ink">{m.name}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Pill tone="brand">Buy {rec.side.toUpperCase()}</Pill>
            {m.termsSource === "prehedge" ? <Pill tone="gain">Pyth terms</Pill> : <Pill tone="warn">Parsed terms</Pill>}
            <Pill>{timeLeft(m.endTs)}</Pill>
            {!compact && <span className="text-[11.5px] text-ink-3">for your {position.asset} {position.side.toUpperCase()} {usd(position.sizeUsd, { decimals: 0 })}</span>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-ink-3">Score</div>
          <div className="text-[18px] font-semibold text-ink num">{rec.score}</div>
        </div>
      </div>

      <div className={cn("mt-3 grid gap-2 text-[12px]", compact ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
        <Metric k="Cost" v={usd(rec.cost)} />
        <Metric k="Payout if paid" v={usd(rec.payout)} tone="gain" />
        <Metric k="Coverage @ stress" v={rec.coverageAtStress === null ? "—" : pct(rec.coverageAtStress, 0)} tone="brand" />
        {!compact && <Metric k="Pays below" v={price(rec.triggerPrice, m.asset)} />}
      </div>

      {!compact && <p className="mt-3 text-[12px] leading-relaxed text-ink-2">{rec.summary}</p>}

      {risks.length > 0 && (
        <div className="mt-2 flex items-start gap-1.5 text-[11.5px] text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{risks.length} basis-risk {risks.length === 1 ? "note" : "notes"}{compact ? "" : ": " + risks[0].text}</span>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" onClick={onHedge}>Review hedge</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          Why? <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </Button>
      </div>

      {open && (
        <div className="mt-3 space-y-2 rounded-[12px] bg-panel-2 p-3 text-[12px] text-ink-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 num">
            <span className="text-ink-3">Loss at trigger {price(rec.triggerPrice, m.asset)}</span><span className="text-right text-loss">{usd(-rec.lossAtTrigger)}</span>
            <span className="text-ink-3">Loss at stress {price(rec.stressPrice, m.asset)}</span><span className="text-right text-loss">{usd(-rec.lossAtStress)}</span>
            <span className="text-ink-3">Tokens / avg price</span><span className="text-right">{num(rec.tokens)} @ {num(rec.avgPrice, 3)}</span>
            <span className="text-ink-3">Implied probability</span><span className="text-right">{pct(rec.impliedProbability)}</span>
            <span className="text-ink-3">Fee (2%) / impact</span><span className="text-right">{usd(rec.fee)} / {(rec.priceImpact * 100).toFixed(2)} pts</span>
            <span className="text-ink-3">Coverage @ trigger</span><span className="text-right">{rec.coverageAtTrigger === null ? "—" : pct(rec.coverageAtTrigger, 0)}</span>
            <span className="text-ink-3">Cost / notional</span><span className="text-right">{pct(rec.costPctOfNotional, 2)}</span>
          </div>
          <ul className="space-y-1.5 pt-1">
            {rec.flags.map((f) => (
              <li key={f.code} className="flex gap-1.5">
                {f.level === "risk" ? <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-loss" /> : f.level === "warn" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />}
                <span>{f.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Metric({ k, v, tone }: { k: string; v: string; tone?: "gain" | "brand" }) {
  return (
    <div className="rounded-[10px] bg-panel-2 px-2.5 py-2">
      <div className="text-[10.5px] text-ink-3">{k}</div>
      <div className={cn("text-[13.5px] font-semibold num", tone === "gain" && "text-gain", tone === "brand" && "text-brand-600")}>{v}</div>
    </div>
  );
}
