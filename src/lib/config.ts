import { PublicKey } from "@solana/web3.js";

/**
 * Verified deployment constants for the PREDICT pm-AMM.
 * Source: @pm-amm/sdk llms.txt + https://predict-pm-amm.dev/hackathon.md
 * The same program id is deployed on devnet and mainnet-beta.
 */
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");

export type Cluster = "devnet" | "mainnet-beta";

export const CLUSTER: Cluster =
  process.env.NEXT_PUBLIC_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet";

export const COLLATERAL = {
  devnet: {
    mint: new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
    symbol: "mUSDC",
    decimals: 6,
    isTestToken: true,
  },
  "mainnet-beta": {
    mint: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
    symbol: "USDC",
    decimals: 6,
    isTestToken: false,
  },
} as const;

export const COLLATERAL_MINT = COLLATERAL[CLUSTER].mint;
export const COLLATERAL_SYMBOL = COLLATERAL[CLUSTER].symbol;
export const TOKEN_DECIMALS = 6; // USDC, YES and NO all use 6 decimals

export const PUBLIC_RPC: Record<Cluster, string> = {
  devnet: "https://api.devnet.solana.com",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
};

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC[CLUSTER];
export const MAINNET_READ_RPC = process.env.NEXT_PUBLIC_MAINNET_RPC_URL || PUBLIC_RPC["mainnet-beta"];

/** Devnet faucet run by the pm-AMM team (1,000 mUSDC per wallet per hour, CORS enabled). */
export const PM_AMM_FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const PM_AMM_REFERENCE_APP = "https://pm-amm-devnet.vercel.app";

/** 2% protocol fee on the USDC leg of every USDC<->YES/NO swap (SWAP_FEE_BPS in the SDK). */
export const SWAP_FEE_BPS = 200;

/** Current Market account size; filters old-layout accounts (per SDK docs). */
export const MARKET_ACCOUNT_SIZE = 443;

export const DEFAULT_SLIPPAGE_BPS = 100; // 1%
export const MAX_SLIPPAGE_BPS = 500; // 5%

export function explorerTx(sig: string): string {
  return `https://solscan.io/tx/${sig}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
}
export function explorerAccount(addr: string): string {
  return `https://solscan.io/account/${addr}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
}
