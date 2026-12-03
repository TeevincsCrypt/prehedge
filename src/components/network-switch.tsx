"use client";
import * as React from "react";
import { ArrowRight, FlaskConical } from "lucide-react";
import { APP_URLS, CLUSTER, IS_MAINNET, type Cluster } from "@/lib/config";
import { useNetworkCheck } from "@/lib/hooks";
import { cn } from "@/lib/format";

const LABEL: Record<Cluster, string> = { "mainnet-beta": "Mainnet", devnet: "Testnet" };

/** Same path on the other deployment (keeps the user on the page they were looking at). */
function goTo(cluster: Cluster) {
  const base = APP_URLS[cluster];
  if (!base) return;
  window.location.href = base + window.location.pathname + window.location.search;
}

/**
 * Mainnet / Testnet switch. Each network is its own deployment of PRE-HEDGE, so switching moves
 * you to the other site (same page). Shows RPC health for the current one. Falls back to a plain
 * status pill when the other deployment's URL isn't configured.
 */
export function NetworkSwitch({ className, block }: { className?: string; block?: boolean }) {
  const net = useNetworkCheck();
  const problem = net.isError ? "RPC unreachable" : net.data?.ok === false ? "Wrong cluster" : null;
  const other: Cluster = IS_MAINNET ? "devnet" : "mainnet-beta";
  const dot = <span className={cn("h-1.5 w-1.5 rounded-full", problem ? "bg-loss" : net.data?.ok ? "bg-gain" : "bg-ink-3")} />;

  if (!APP_URLS[other]) {
    return (
      <span className={cn("glass-soft inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium", problem ? "text-loss" : "text-ink-2", className)} title={problem ?? `Connected to Solana ${CLUSTER}`}>
        {dot} {problem ?? LABEL[CLUSTER]}
      </span>
    );
  }
  const order: Cluster[] = ["mainnet-beta", "devnet"];
  return (
    <div role="radiogroup" aria-label="Network" className={cn("glass-soft inline-flex h-8 items-center rounded-full p-0.5 text-[12px] font-medium", block && "grid w-full grid-cols-2", className)}>
      {order.map((c) =>
        c === CLUSTER ? (
          <span key={c} role="radio" aria-checked className={cn("glass-lens inline-flex h-7 items-center justify-center gap-1.5 rounded-full px-3", problem ? "text-loss" : "text-ink")} title={problem ?? `You are on ${LABEL[c]} (Solana ${c})`}>
            {dot} {problem ?? LABEL[c]}
          </span>
        ) : (
          <button key={c} role="radio" aria-checked={false} onClick={() => goTo(c)} className="inline-flex h-7 items-center justify-center rounded-full px-3 text-ink-3 hover:text-ink" title={c === "devnet" ? "Open the testnet site (Solana devnet, free test tokens)" : "Open the mainnet site (real USDC)"}>
            {LABEL[c]}
          </button>
        ),
      )}
    </div>
  );
}

/** Slim strip on the testnet deployment so nobody confuses it with real money. */
export function TestnetBanner() {
  if (IS_MAINNET) return null;
  return (
    <div className="relative z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-[#2b2930] px-4 py-2 text-center text-[12.5px] text-white/90">
      <span className="inline-flex items-center gap-1.5 font-medium text-white"><FlaskConical className="h-3.5 w-3.5 text-[#ffb07f]" /> Testnet · Solana devnet</span>
      <span className="text-white/70">Free test tokens (mUSDC) with no real value. Perps trading is mainnet-only.</span>
      {APP_URLS["mainnet-beta"] && (
        <button onClick={() => goTo("mainnet-beta")} className="inline-flex items-center gap-1 font-medium text-[#ffb07f] hover:underline">
          Switch to mainnet <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
