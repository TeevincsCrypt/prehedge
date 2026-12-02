"use client";
import { Button, Pill } from "@/components/ui";
import { usePortfolio } from "@/lib/portfolio";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/format";

export function StatusPill({ status }: { status: "submitted" | "confirmed" | "failed" }) {
  return <Pill tone={status === "confirmed" ? "gain" : status === "failed" ? "loss" : "violet"} dot>{status === "confirmed" ? "Confirmed" : status === "failed" ? "Failed" : "Pending"}</Pill>;
}

export function ExampleButton({ className }: { className?: string }) {
  const add = useAppStore((s) => s.addPosition);
  const pf = usePortfolio();
  const spot = pf.prices.SOL?.price;
  return (
    <Button
      variant="secondary"
      className={cn(className)}
      disabled={!spot}
      onClick={() =>
        spot &&
        add({ id: crypto.randomUUID(), asset: "SOL", side: "long", sizeUsd: 1000, entryPrice: Math.round(spot * 100) / 100, leverage: 5, horizonDays: 7, source: "manual", createdAt: Date.now() })
      }
    >
      Try a $1,000 5x SOL long
    </Button>
  );
}

