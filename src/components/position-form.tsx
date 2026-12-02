"use client";
import * as React from "react";
import { Button, Dialog, Field, Input, Notice, Segmented } from "@/components/ui";
import { usePrices } from "@/lib/hooks";
import { useAppStore } from "@/lib/store";
import { collateral, estimateLiquidationPrice, validatePosition, type PerpPosition, type Side } from "@/lib/risk/perp";
import type { Asset } from "@/lib/markets/parse";
import { price, usd } from "@/lib/format";

export function PositionForm({ open, onOpenChange, editing }: { open: boolean; onOpenChange: (o: boolean) => void; editing?: PerpPosition | null }) {
  const { prices } = usePrices();
  const add = useAppStore((s) => s.addPosition);
  const update = useAppStore((s) => s.updatePosition);
  const [asset, setAsset] = React.useState<Asset>("SOL");
  const [side, setSide] = React.useState<Side>("long");
  const [size, setSize] = React.useState("1000");
  const [entry, setEntry] = React.useState("");
  const [lev, setLev] = React.useState("5");
  const [liq, setLiq] = React.useState("");
  const [stop, setStop] = React.useState("");
  const [horizon, setHorizon] = React.useState("7");
  const [errors, setErrors] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      setAsset(editing.asset);
      setSide(editing.side);
      setSize(String(editing.sizeUsd));
      setEntry(String(editing.entryPrice));
      setLev(String(editing.leverage));
      setLiq(editing.liquidationPrice ? String(editing.liquidationPrice) : "");
      setStop(editing.stopLoss ? String(editing.stopLoss) : "");
      setHorizon(String(editing.horizonDays ?? 7));
    } else {
      setErrors([]);
      setLiq("");
      setStop("");
    }
  }, [open, editing]);

  const spot = prices[asset]?.price;
  React.useEffect(() => {
    if (open && !editing && spot) setEntry(spot.toFixed(asset === "BTC" ? 0 : 2));
  }, [asset, spot, open, editing]);

  const parsed: Partial<PerpPosition> = {
    asset,
    side,
    sizeUsd: Number(size),
    entryPrice: Number(entry),
    leverage: Number(lev),
    liquidationPrice: liq ? Number(liq) : undefined,
    stopLoss: stop ? Number(stop) : undefined,
    horizonDays: Number(horizon) || 7,
  };
  const estLiq = Number(entry) > 0 && Number(lev) >= 1 ? estimateLiquidationPrice({ side, entryPrice: Number(entry), leverage: Number(lev) }) : null;

  function save() {
    const errs = validatePosition(parsed);
    if (!(Number(horizon) > 0 && Number(horizon) <= 365)) errs.push("Horizon must be 1–365 days.");
    setErrors(errs);
    if (errs.length) return;
    const p: PerpPosition = {
      id: editing?.id ?? crypto.randomUUID(),
      asset,
      side,
      sizeUsd: Number(size),
      entryPrice: Number(entry),
      leverage: Number(lev),
      liquidationPrice: liq ? Number(liq) : undefined,
      stopLoss: stop ? Number(stop) : undefined,
      horizonDays: Number(horizon),
      source: "manual",
      createdAt: editing?.createdAt ?? Date.now(),
    };
    if (editing) update(p);
    else add(p);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={editing ? "Edit position" : "Add a perpetual position"} description="Declare the exposure you want to protect. It stays in this browser.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Asset">
            <Segmented value={asset} onChange={setAsset} className="w-full" options={(["SOL", "BTC", "ETH"] as Asset[]).map((a) => ({ value: a, label: a }))} />
          </Field>
          <Field label="Direction">
            <Segmented value={side} onChange={setSide} className="w-full" options={[{ value: "long", label: "LONG", tone: "gain" }, { value: "short", label: "SHORT", tone: "loss" }]} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Position size (notional)" hint="The full notional value of the position, e.g. $1,000 at 5x uses $200 collateral.">
            <Input inputMode="decimal" prefix="$" value={size} onChange={(e) => setSize(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
          <Field label="Entry price">
            <Input inputMode="decimal" prefix="$" value={entry} onChange={(e) => setEntry(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Leverage">
            <Input inputMode="decimal" value={lev} onChange={(e) => setLev(e.target.value.replace(/[^\d.]/g, ""))} suffix="x" />
          </Field>
          <Field label="Hedge horizon" hint="How long you plan to hold. Used to flag markets that expire too early or late.">
            <Input inputMode="numeric" value={horizon} onChange={(e) => setHorizon(e.target.value.replace(/[^\d]/g, ""))} suffix="days" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Liquidation price (optional)" hint="From your exchange. If empty we estimate it with isolated margin and a 0.5% maintenance margin.">
            <Input inputMode="decimal" prefix="$" placeholder={estLiq ? `est. ${estLiq.toFixed(2)}` : "—"} value={liq} onChange={(e) => setLiq(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
          <Field label="Stop-loss (optional)">
            <Input inputMode="decimal" prefix="$" value={stop} onChange={(e) => setStop(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        </div>
        {Number(size) > 0 && Number(lev) >= 1 && (
          <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-panel-2 p-3 text-[12px]">
            <div>
              <div className="text-ink-3">Collateral</div>
              <div className="font-semibold num">{usd(collateral({ sizeUsd: Number(size), leverage: Number(lev) }))}</div>
            </div>
            <div>
              <div className="text-ink-3">Size in {asset}</div>
              <div className="font-semibold num">{Number(entry) > 0 ? (Number(size) / Number(entry)).toFixed(4) : "—"}</div>
            </div>
            <div>
              <div className="text-ink-3">Liquidation</div>
              <div className="font-semibold num">{liq ? price(Number(liq), asset) : estLiq ? `~${price(estLiq, asset)}` : "none"}</div>
            </div>
          </div>
        )}
        {errors.length > 0 && (
          <Notice tone="loss">
            <ul className="list-disc pl-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </Notice>
        )}
        <Notice tone="neutral">
          <b>Self-declared position.</b> PRE-HEDGE does not read this from a perp exchange yet, so it is labelled “Manual” everywhere and never shown as verified.
        </Notice>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>{editing ? "Save changes" : "Add position"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
