"use client";
import { IS_MAINNET } from "@/lib/config";
import { Button, Pill } from "@/components/ui";
import { usePortfolio } from "@/lib/portfolio";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/format";

/** How a market's resolution terms are known: PRE-HEDGE registry, on-chain oracle program, or title parsing. */
export function TermsPill({ source, long }: { source: "prehedge" | "oracle" | "parsed"; long?: boolean }) {
  if (source === "prehedge") return <Pill tone="gain">{long ? "Published Pyth rule" : "Pyth rule"}</Pill>;
  if (source === "oracle") return <Pill tone="gain">{long ? "On-chain oracle terms" : "On-chain terms"}</Pill>;
  return <Pill tone="warn">{long ? "Parsed from title" : "Parsed"}</Pill>;
}

export function StatusPill({ status }: { status: "submitted" | "confirmed" | "failed" }) {
  return <Pill tone={status === "confirmed" ? "gain" : status === "failed" ? "loss" : "violet"} dot>{status === "confirmed" ? "Confirmed" : status === "failed" ? "Failed" : "Pending"}</Pill>;
}

export function ExampleButton({ className }: { className?: string }) {
  const add = useAppStore((s) => s.addPosition);
  const pf = usePortfolio();
  const spot = pf.prices.SOL?.price;
  if (IS_MAINNET) return null; // mainnet: real on-chain positions only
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

