/**
 * PRE-HEDGE market registry: markets PRE-HEDGE created on the pm-AMM, with their full,
 * published settlement terms. Written by scripts/create-markets.cjs, updated by
 * scripts/resolve-markets.cjs, committed to the repo so anyone can audit it.
 */
import registryJson from "../../../data/prehedge-markets.json";
import type { Asset, Direction } from "./parse";

export interface RegistryMarket {
  marketPda: string;
  marketId: string;
  name: string;
  asset: Asset;
  direction: Direction;
  strike: number;
  inclusive: boolean;
  expiryTs: number;
  oracle: { provider: "pyth"; feedId: string; account: string; cluster: string };
  resolutionRule: string;
  authority: string;
  seed?: { spot: number; spotPublishTime: number; vol: number; initialPriceBps: number; depositUsdc: number };
  createTx: string;
  createdAt: string;
  resolution: null | {
    outcome: "yes" | "no";
    settlePrice: number;
    publishTime: number;
    observedAt: string;
    resolveTx: string;
  };
}

interface Registry {
  version: number;
  program: string;
  cluster: string;
  markets: RegistryMarket[];
}

export const REGISTRY = registryJson as Registry;

export const registryByPda = new Map(REGISTRY.markets.map((m) => [m.marketPda, m]));
