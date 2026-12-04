"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { PerpPosition } from "@/lib/risk/perp";
import { DEFAULT_SLIPPAGE_BPS, IS_MAINNET } from "@/lib/config";

export type ActivityKind = "buy" | "sell" | "claim" | "faucet" | "perp-open" | "perp-close";

/** A transaction submitted from PRE-HEDGE. Amounts are read back from the confirmed tx. */
export interface ActivityItem {
  signature: string;
  kind: ActivityKind;
  wallet: string;
  marketPda?: string;
  marketName?: string;
  side?: "yes" | "no";
  status: "submitted" | "confirmed" | "failed";
  error?: string;
  /** Quote shown to the user at signing time (human units). */
  quoted?: { amountIn: number; out: number; fee: number };
  /** Verified from on-chain pre/post token balances (human units). */
  verified?: { collateralDelta: number; outcomeDelta: number; slot: number; blockTime: number | null };
  /** Jupiter Perps request outcome (kinds perp-open / perp-close). */
  perp?: { asset: string; side: "long" | "short"; sizeUsd: number; collateralUsd: number; outcome: "executed" | "refunded" | "pending"; keeperSignature?: string; fillPrice?: number };
  createdAt: number;
}

export interface Settings {
  coverageTarget: number;
  slippageBps: number;
  maxSpend: number;
  stressMove: number;
}

interface State {
  positions: PerpPosition[];
  activity: ActivityItem[];
  settings: Settings;
  /** Has the user opted into a devnet burner wallet? */
  burnerEnabled: boolean;
  addPosition: (p: PerpPosition) => void;
  updatePosition: (p: PerpPosition) => void;
  removePosition: (id: string) => void;
  upsertActivity: (a: ActivityItem) => void;
  setSettings: (s: Partial<Settings>) => void;
  setBurnerEnabled: (v: boolean) => void;
}

export const useAppStore = create<State>()(
  persist(
    (set) => ({
      positions: [],
      activity: [],
      settings: { coverageTarget: 0.5, slippageBps: DEFAULT_SLIPPAGE_BPS, maxSpend: 100, stressMove: 0.15 },
      burnerEnabled: false,
      addPosition: (p) => set((s) => ({ positions: [...s.positions, p] })),
      updatePosition: (p) => set((s) => ({ positions: s.positions.map((x) => (x.id === p.id ? p : x)) })),
      removePosition: (id) => set((s) => ({ positions: s.positions.filter((x) => x.id !== id) })),
      upsertActivity: (a) =>
        set((s) => {
          const i = s.activity.findIndex((x) => x.signature === a.signature);
          if (i === -1) return { activity: [a, ...s.activity].slice(0, 200) };
          const next = [...s.activity];
          next[i] = { ...next[i], ...a };
          return { activity: next };
        }),
      setSettings: (x) => set((s) => ({ settings: { ...s.settings, ...x } })),
      setBurnerEnabled: (v) => set({ burnerEnabled: v }),
    }),
    {
      name: "prehedge-v1",
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);

/** zustand persist hydrates after mount; use to avoid SSR/client mismatches. */
import { useEffect, useState } from "react";
export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}

const NO_POSITIONS: PerpPosition[] = [];
/**
 * Self-declared (manual) positions. Mainnet shows real, on-chain positions only, so manual ones
 * (including any stored earlier in this browser) are ignored there; testnet keeps them.
 */
export function useManualPositions(): PerpPosition[] {
  const positions = useAppStore((s) => s.positions);
  return IS_MAINNET ? NO_POSITIONS : positions;
}
