import type { MarketSnapshot } from "@/lib/pmamm/quote";
import type { ParsedTerms } from "./parse";
import type { PythPrice } from "@/lib/pyth";
import type { Asset } from "./parse";
import type { RegistryMarket } from "./registry";

/** Serializable market record returned by /api/markets. */
export interface MarketDTO {
  pda: string;
  marketId: string;
  name: string;
  authority: string;
  yesMint: string;
  noMint: string;
  startTs: number;
  endTs: number;
  snapshot: MarketSnapshot;
  /** YES probability accrued to fetch time. */
  yesPrice: number;
  poolValueUsd: number;
  terms: ParsedTerms | null;
  /** prehedge = PRE-HEDGE registry; oracle = terms stored on-chain by an oracle wrapper program; parsed = from the title only. */
  termsSource: "prehedge" | "oracle" | "parsed";
  resolutionRule?: string;
  oracle?: { program: string; termsAccount: string; priceAccount: string; feedId: string };
  registry?: { oracleAccount: string; createTx: string; resolution: RegistryMarket["resolution"] };
}

export interface MarketsResponse {
  fetchedAt: number;
  cluster: string;
  programId: string;
  totalMarkets: number;
  liveMarkets: number;
  markets: MarketDTO[];
  prices: Partial<Record<Asset, PythPrice>>;
}
