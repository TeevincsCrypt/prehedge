"use client";
import * as React from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usd, price as fmtPrice } from "@/lib/format";

export interface PayoffPoint {
  price: number;
  unhedged: number;
  hedged: number;
}

export function PayoffChart({
  data,
  asset,
  current,
  marker,
  liquidation,
  strikes = [],
  height = 300,
  showHedged = true,
}: {
  data: PayoffPoint[];
  asset: string;
  current?: number;
  marker?: number;
  liquidation?: number | null;
  strikes?: number[];
  height?: number;
  showHedged?: boolean;
}) {
  const gid = React.useId().replace(/:/g, "");
  const lo = data[0]?.price ?? 0;
  const hi = data[data.length - 1]?.price ?? 1;
  const inRange = (x?: number | null) => x !== undefined && x !== null && x > lo && x < hi;
  const ticks = React.useMemo(() => {
    const raw = (hi - lo) / 6;
    if (!(raw > 0)) return undefined;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
    const out: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(Number(t.toFixed(6)));
    return out;
  }, [lo, hi]);
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 12, bottom: 4, left: 4 }}>
          <defs>
            <linearGradient id={`h-${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#eeebe6" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="price"
            type="number"
            domain={[lo, hi]}
            tickFormatter={(v) => fmtPrice(v, asset)}
            tick={{ fontSize: 11, fill: "#9a968f" }}
            axisLine={false}
            tickLine={false}
            ticks={ticks}
          />
          <YAxis tickFormatter={(v) => usd(v, { decimals: 0, compact: true })} tick={{ fontSize: 11, fill: "#9a968f" }} axisLine={false} tickLine={false} width={64} />
          <ReferenceLine y={0} stroke="#cfcac2" />
          {inRange(liquidation) && <ReferenceLine x={liquidation!} stroke="var(--loss)" strokeDasharray="4 4" label={{ value: "Liq.", position: "insideBottomLeft", fill: "var(--loss)", fontSize: 11 }} />}
          {strikes.filter(inRange).map((s) => (
            <ReferenceLine key={s} x={s} stroke="var(--violet)" strokeDasharray="2 4" label={{ value: `K ${fmtPrice(s, asset)}`, position: "insideTopRight", fill: "var(--violet)", fontSize: 11 }} />
          ))}
          {inRange(current) && <ReferenceLine x={current!} stroke="#9a968f" strokeDasharray="3 3" label={{ value: "Now", position: "insideBottomRight", fill: "#9a968f", fontSize: 11 }} />}
          {inRange(marker) && <ReferenceLine x={marker!} stroke="var(--brand)" strokeWidth={2} />}
          <Tooltip
            cursor={{ stroke: "#d7d2ca" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as PayoffPoint;
              return (
                <div className="rounded-[12px] border border-line bg-panel px-3 py-2 text-[12px] shadow-lg num">
                  <div className="mb-1 font-semibold text-ink">{asset} at {fmtPrice(Number(label), asset)}</div>
                  <div className="flex justify-between gap-6 text-ink-3">Without protection <span className={p.unhedged < 0 ? "text-loss" : "text-gain"}>{usd(p.unhedged, { sign: true })}</span></div>
                  {showHedged && <div className="flex justify-between gap-6 text-ink-3">With PRE-HEDGE <span className={p.hedged < 0 ? "text-loss" : "text-gain"}>{usd(p.hedged, { sign: true })}</span></div>}
                </div>
              );
            }}
          />
          <Line type="linear" dataKey="unhedged" stroke="#a8a39b" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} name="Without protection" />
          {showHedged && <Area type="linear" dataKey="hedged" stroke="var(--brand)" strokeWidth={2.5} fill={`url(#h-${gid})`} dot={false} isAnimationActive={false} name="With PRE-HEDGE" />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend({ showHedged = true }: { showHedged?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-ink-3">
      <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 border-t-2 border-dashed border-[#a8a39b]" /> Without protection</span>
      {showHedged && <span className="flex items-center gap-1.5"><span className="h-1 w-5 rounded bg-brand" /> With PRE-HEDGE</span>}
      <span className="flex items-center gap-1.5"><span className="h-3 w-0 border-l-2 border-dashed border-loss" /> Liquidation</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-0 border-l-2 border-dotted border-violet" /> Hedge strike</span>
    </div>
  );
}
