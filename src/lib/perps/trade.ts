/**
 * Jupiter Perps transactions from the browser. The user signs one transaction that creates a
 * *market request* (collateral moves into the request's escrow account); one of Jupiter's keepers
 * then executes it at the oracle price, or closes it and refunds the escrow if it cannot (price
 * limit hit, liquidity, expiry after ~45 s). PRE-HEDGE never holds funds or keys.
 */
import { ComputeBudgetProgram, type Connection, type PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { buildAndSend, type TxStage } from "@/lib/pmamm/trade";
import type { AppSigner } from "@/components/providers";
import type { Asset } from "@/lib/markets/parse";
import idlJson from "./jupiter-idl.json";
import {
  JUP_CUSTODIES,
  buildCloseRequest,
  buildOpenRequest,
  decodePosition,
  isPositionRequest,
  type CollateralSymbol,
  type JupPosition,
  type PerpSide,
} from "./jupiter";

export type PerpStage = TxStage | "keeper";

export function jupiterErrorByCode(code: number): string | null {
  const e = idlJson.errors.find((x) => x.code === code);
  if (!e) return null;
  if (code === 6021) return "Price moved past your slippage limit. Nothing was opened; try again or widen slippage.";
  return `Jupiter Perps: ${e.msg || e.name} (code ${code})`;
}

export interface KeeperOutcome {
  status: "executed" | "refunded" | "pending";
  position: JupPosition | null;
  keeperSignature?: string;
}

/**
 * Poll until the request account disappears (a keeper executed or refunded it), then compare the
 * position before/after to tell which. HTTP polling only, so it works through the /api/rpc relay.
 */
export async function waitForKeeper(
  connection: Connection,
  positionRequest: PublicKey,
  position: PublicKey,
  before: JupPosition | null,
  requestSignature: string,
  timeoutMs = 75_000,
): Promise<KeeperOutcome> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await new Promise((r) => setTimeout(r, 1500));
    const [req, pos] = await connection.getMultipleAccountsInfo([positionRequest, position]).catch(() => [undefined, undefined]);
    if (req === undefined) continue; // RPC hiccup
    if (isPositionRequest(req?.data)) continue; // still waiting for a keeper
    const after = pos ? decodePosition(pos.data) : null;
    const changed =
      (after?.updateTime ?? 0) !== (before?.updateTime ?? 0) || (after?.sizeUsd ?? 0) !== (before?.sizeUsd ?? 0);
    const sigs = await connection.getSignaturesForAddress(positionRequest, { limit: 8 }).catch(() => []);
    const keeperSignature = sigs.find((s) => !s.err && s.signature !== requestSignature)?.signature;
    return { status: changed ? "executed" : "refunded", position: after, keeperSignature };
  }
  return { status: "pending", position: null };
}

async function readPosition(connection: Connection, position: PublicKey): Promise<JupPosition | null> {
  const info = await connection.getAccountInfo(position);
  return info ? decodePosition(info.data) : null;
}

export async function openPerp(args: {
  connection: Connection;
  signer: AppSigner;
  asset: Asset;
  side: PerpSide;
  collateralUsdc: number;
  sizeUsd: number;
  priceLimit: number;
  minSwapOutRaw: bigint | null;
  onStage: (s: PerpStage, extra?: { signature?: string }) => void;
}): Promise<{ signature: string; positionAddress: string } & KeeperOutcome> {
  const { connection, signer, onStage } = args;
  if (!(args.collateralUsdc > 0) || !(args.sizeUsd > 0)) throw new Error("Invalid size");
  onStage("building");
  const req = buildOpenRequest({
    owner: signer.publicKey,
    asset: args.asset,
    side: args.side,
    collateralUsdcRaw: BigInt(Math.floor(args.collateralUsdc * 1e6)),
    sizeUsd: args.sizeUsd,
    priceLimit: args.priceLimit,
    minSwapOutRaw: args.minSwapOutRaw,
  });
  const before = await readPosition(connection, req.position);
  const signature = await buildAndSend(
    connection,
    signer,
    [ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }), req.ix],
    onStage,
    null,
    jupiterErrorByCode,
  );
  onStage("keeper", { signature });
  const outcome = await waitForKeeper(connection, req.positionRequest, req.position, before, signature);
  return { signature, positionAddress: req.position.toBase58(), ...outcome };
}

export async function closePerp(args: {
  connection: Connection;
  signer: AppSigner;
  position: PublicKey;
  asset: Asset;
  side: PerpSide;
  collateral: CollateralSymbol;
  priceLimit: number;
  onStage: (s: PerpStage, extra?: { signature?: string }) => void;
}): Promise<{ signature: string } & KeeperOutcome> {
  const { connection, signer, onStage } = args;
  onStage("building");
  // Receive in the position's stablecoin (USDC for everything PRE-HEDGE opens).
  const receive: CollateralSymbol = args.side === "short" ? args.collateral : "USDC";
  const mint = JUP_CUSTODIES[receive].mint;
  const req = buildCloseRequest({ owner: signer.publicKey, position: args.position, asset: args.asset, side: args.side, collateral: args.collateral, priceLimit: args.priceLimit, receive });
  const before = await readPosition(connection, args.position);
  const signature = await buildAndSend(
    connection,
    signer,
    [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
      createAssociatedTokenAccountIdempotentInstruction(signer.publicKey, getAssociatedTokenAddressSync(mint, signer.publicKey), signer.publicKey, mint),
      req.ix,
    ],
    onStage,
    null,
    jupiterErrorByCode,
  );
  onStage("keeper", { signature });
  const outcome = await waitForKeeper(connection, req.positionRequest, args.position, before, signature);
  return { signature, ...outcome };
}
