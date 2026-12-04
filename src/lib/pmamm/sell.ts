/**
 * Selling outcome tokens back to a pm-AMM pool (exiting a hedge before expiry).
 * Exact quote from a fresh read of the market, `minOutput` from the user's slippage, the official
 * SDK swap instruction (yesToUsdc / noToUsdc), then the received USDC is verified from the
 * confirmed transaction's token balances.
 */
import { PublicKey, type Connection } from "@solana/web3.js";
import { i80f48ToNumber } from "@pm-amm/sdk/math";
import type { AppSigner } from "@/components/providers";
import { minOutput, quoteSwap, type MarketSnapshot, type SwapQuote } from "./quote";
import { executeSwap, fetchFreshMarket, outcomeMintFor, verifyDeltas, type TxStage, type VerifiedDeltas } from "./trade";

export const RAW = 1_000_000;

export async function readSnapshot(connection: Connection, pda: string): Promise<{ snap: MarketSnapshot; authority: PublicKey }> {
  const m = await fetchFreshMarket(connection, new PublicKey(pda));
  if (!m) throw new Error("Market account not found");
  return {
    snap: {
      lZero: i80f48ToNumber(m.lZero),
      reserveYes: i80f48ToNumber(m.reserveYes),
      reserveNo: i80f48ToNumber(m.reserveNo),
      endTs: m.endTs.toNumber(),
      lastAccrualTs: m.lastAccrualTs.toNumber(),
      resolved: m.resolved,
      winningSide: m.winningSide,
    },
    authority: m.authority,
  };
}

/** Raw token amount for a fraction of a UI balance (100% is exact, partial rounds down). */
export function tokensRawFor(tokensUi: number, fraction: number): number {
  const all = Math.round(tokensUi * RAW);
  return fraction >= 1 ? all : Math.floor(all * fraction);
}

export function quoteSell(snap: MarketSnapshot, side: "yes" | "no", tokensRaw: number): SwapQuote {
  return quoteSwap(snap, side === "yes" ? "yesToUsdc" : "noToUsdc", tokensRaw);
}

export async function sellOutcome(args: {
  connection: Connection;
  signer: AppSigner;
  pda: string;
  side: "yes" | "no";
  tokensRaw: number;
  slippageBps: number;
  onStage: (s: TxStage, extra?: { signature?: string }) => void;
}): Promise<{ signature: string; quote: SwapQuote; verified: VerifiedDeltas | null }> {
  const { connection, signer, pda, side, tokensRaw, slippageBps, onStage } = args;
  onStage("building");
  const { snap, authority } = await readSnapshot(connection, pda); // fresh, just before signing
  const quote = quoteSell(snap, side, tokensRaw);
  if (quote.out <= 0) throw new Error("The pool cannot buy these tokens back right now (no liquidity).");
  const market = new PublicKey(pda);
  const signature = await executeSwap({
    connection,
    signer,
    market,
    direction: side === "yes" ? "yesToUsdc" : "noToUsdc",
    amountInRaw: tokensRaw,
    minOutputRaw: Math.max(1, minOutput(quote, slippageBps)),
    creatorAuthority: authority,
    onStage,
  });
  onStage("verifying");
  const verified = await verifyDeltas(connection, signature, signer.publicKey, outcomeMintFor(connection, market, side)).catch(() => null);
  return { signature, quote, verified };
}
