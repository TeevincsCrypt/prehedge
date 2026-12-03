"use client";
import * as React from "react";
import { Settings2 } from "lucide-react";
import { Button, Dialog, Field, Input, Notice } from "@/components/ui";
import { useAppStore } from "@/lib/store";

/** Inputs of the Smart Hedge Engine (persisted). */
export function EngineSettingsFields() {
  const s = useAppStore((x) => x.settings);
  const set = useAppStore((x) => x.setSettings);
  return (
    <div className="space-y-4">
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
  );
}

/** Small button that opens the engine settings in a dialog. */
export function EngineSettingsButton({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" className={className} onClick={() => setOpen(true)} aria-label="Hedge engine settings">
        <Settings2 className="h-3.5 w-3.5" /> Settings
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Hedge engine settings" description="Deterministic inputs: every recommendation is reproducible from these numbers.">
        <EngineSettingsFields />
      </Dialog>
    </>
  );
}
