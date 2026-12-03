"use client";
/**
 * Real pm-AMM transactions, built with the official SDK's instruction builders.
 *
 * Pipeline: build → simulate → (user signs in wallet) → send → confirm → verify.
 *  - `ix.swap` requires BOTH the user's YES and NO token accounts to exist for every direction
 *    (else AccountNotInitialized 3012), so we prepend idempotent ATA creation for both.
 *  - swaps use the HEAVY compute budget (1.4M CU) per the SDK's CU constants.
 *  - `minOutput` comes from the exact quote and the user's slippage tolerance; the program
 *    reverts with SlippageExceeded (6007) if the fill would be worse.
 *  - after confirmation we read the transaction's pre/post token balances to report what was
 *    ACTUALLY spent and received (not what was quoted).
 */
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PmAmmClient, PM_AMM_ERRORS, mapAnchorError } from "@pm-amm/sdk";
import { COLLATERAL_MINT, COLLATERAL_SYMBOL, IS_MAINNET, PM_AMM_PROGRAM_ID } from "@/lib/config";
import type { AppSigner } from "@/components/providers";
import type { SwapDirection } from "./quote";

export type TxStage = "idle" | "building" | "simulating" | "signing" | "sending" | "confirming" | "verifying" | "done" | "error";

const HEAVY_CU = 1_400_000;
/** Mainnet priority fee, micro-lamports per compute unit. */
const PRIORITY_MICROLAMPORTS = 50_000;

function readClient(connection: Connection) {
  return PmAmmClient.readOnly(connection, PM_AMM_PROGRAM_ID, COLLATERAL_MINT);
}

function byCode(code: number): string | null {
  if (code === 6007) return "Slippage exceeded: the price moved more than your tolerance. Refresh the quote and try again.";
  const m = PM_AMM_ERRORS.get(code);
  return m ? `${m.name}${m.msg ? `: ${m.msg}` : ""} (code ${code})` : null;
}

export function friendlyError(e: unknown, logs?: string[] | null): string {
  const mapped = mapAnchorError(e);
  if (mapped) {
    if (mapped.code === 6007) return "Slippage exceeded: the price moved more than your tolerance. Refresh the quote and try again.";
    return `${mapped.name}${mapped.msg ? `: ${mapped.msg}` : ""} (code ${mapped.code})`;
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/User rejected|rejected the request|declined/i.test(msg)) return "You rejected the transaction in your wallet. Nothing was sent.";
  if (/insufficient funds|insufficient lamports/i.test(msg)) return "Not enough SOL to pay network fees and token-account rent.";
  if (/0x1\b|insufficient funds/i.test(msg) || logs?.some((l) => /insufficient funds/i.test(l))) return `Insufficient ${COLLATERAL_SYMBOL} balance for this trade.`;
  if (/blockhash not found|block height exceeded|expired/i.test(msg)) return "The transaction expired before it was confirmed. Nothing was charged; please retry.";
  const custom = msg.match(/custom program error: 0x([0-9a-f]+)/i);
  if (custom) {
    const code = parseInt(custom[1], 16);
    return byCode(code) ?? `Program error ${code}`;
  }
  return msg.length > 220 ? msg.slice(0, 220) + "…" : msg;
}

/** Lamports below which we ask the PRE-HEDGE devnet sponsor to pay fees + token-account rent. */
const SELF_PAY_MIN_LAMPORTS = 8_000_000;

/**
 * Returns the sponsor pubkey if the user cannot pay fees/rent themselves and the (devnet-only)
 * sponsor is configured and funded; otherwise null (the user pays their own fees).
 */
export async function pickFeePayer(connection: Connection, user: PublicKey): Promise<PublicKey | null> {
  const bal = await connection.getBalance(user).catch(() => 0);
  if (IS_MAINNET) {
    // No sponsorship with real SOL: the user always pays their own fees and rent.
    if (bal === 0) throw new Error("Your wallet has no SOL for network fees. Add a little SOL (about 0.01) to trade on mainnet.");
    return null;
  }
  if (bal >= SELF_PAY_MIN_LAMPORTS) return null;
  try {
    const r = await fetch("/api/sponsor");
    const j = (await r.json()) as { enabled?: boolean; publicKey?: string };
    if (j.enabled && j.publicKey) return new PublicKey(j.publicKey);
  } catch {
    /* no sponsor available */
  }
  if (bal === 0) throw new Error("Your wallet has no devnet SOL for network fees, and fee sponsorship is unavailable right now. Get devnet SOL at faucet.solana.com.");
  return null;
}

async function sponsorSign(tx: Transaction): Promise<Transaction> {
  const r = await fetch("/api/sponsor", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64") }),
  });
  const j = (await r.json()) as { transaction?: string; error?: string };
  if (!r.ok || !j.transaction) throw new Error(j.error ?? `Fee sponsor error ${r.status}`);
  const signed = Transaction.from(Buffer.from(j.transaction, "base64"));
  // Defence in depth: the sponsor must have signed exactly the message we built.
  if (!signed.serializeMessage().equals(tx.serializeMessage())) throw new Error("Fee sponsor returned a different transaction — aborted.");
  return signed;
}

export async function buildAndSend(
  connection: Connection,
  signer: AppSigner,
  ixs: TransactionInstruction[],
  onStage: (s: TxStage, extra?: { signature?: string }) => void,
  feePayer: PublicKey | null = null,
  /** Maps a custom program error code to a message (defaults to pm-AMM errors). */
  mapCode: (code: number) => string | null = byCode,
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  let tx = new Transaction({ feePayer: feePayer ?? signer.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);

  onStage("simulating");
  const sim = await connection.simulateTransaction(tx);
  if (sim.value.err) {
    const logs = sim.value.logs ?? [];
    const anchorLine = logs.find((l) => /Error Message:/.test(l)) ?? logs.find((l) => /Error Code:/.test(l));
    const customHex = JSON.stringify(sim.value.err).match(/"Custom":(\d+)/);
    let msg = anchorLine?.replace(/^Program log: /, "") ?? JSON.stringify(sim.value.err);
    if (customHex) msg = mapCode(Number(customHex[1])) ?? msg;
    if (logs.some((l) => /insufficient (funds|lamports)/i.test(l))) msg = `Insufficient balance (${COLLATERAL_SYMBOL} or SOL for fees/rent).`;
    throw new Error(`Simulation failed — nothing was sent. ${msg}`);
  }

  if (IS_MAINNET) {
    // Mainnet: size the compute limit to what the simulation used (+20% headroom) and pay a small
    // priority fee so the trade lands under congestion. Cost = limit × price ≈ 0.00004 SOL for a swap.
    const units = Math.min(HEAVY_CU, Math.ceil((sim.value.unitsConsumed ?? HEAVY_CU) * 1.2) + 10_000);
    const body = ixs.filter((ix) => !ix.programId.equals(ComputeBudgetProgram.programId));
    tx = new Transaction({ feePayer: feePayer ?? signer.publicKey, blockhash, lastValidBlockHeight }).add(
      ComputeBudgetProgram.setComputeUnitLimit({ units }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }),
      ...body,
    );
  }

  if (feePayer) tx = await sponsorSign(tx);
  onStage("signing");
  const signed = await signer.signTransaction(tx);
  onStage("sending");
  const wire = signed.serialize();
  const signature = await connection.sendRawTransaction(wire, { skipPreflight: true, maxRetries: 3 });
  onStage("confirming", { signature });
  const err = await confirmByPolling(connection, signature, wire, lastValidBlockHeight);
  if (err) throw Object.assign(new Error(`Transaction failed on-chain: ${JSON.stringify(err)}`), { signature });
  return signature;
}

/**
 * HTTP-only confirmation (works through the /api/rpc relay, which has no websocket): poll the
 * signature status, re-broadcast the same signed bytes every few seconds (helps under mainnet
 * congestion; the same signature can only land once), and stop once the blockhash has expired.
 * Returns the on-chain error, or null on success.
 */
async function confirmByPolling(connection: Connection, signature: string, wire: Buffer, lastValidBlockHeight: number): Promise<unknown | null> {
  const started = Date.now();
  for (let i = 0; ; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const { value } = await connection.getSignatureStatuses([signature]).catch(() => ({ value: [null] }));
    const st = value[0];
    if (st?.err) return st.err;
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return null;
    if (i % 4 === 3) {
      const height = await connection.getBlockHeight("confirmed").catch(() => 0);
      if (height > lastValidBlockHeight) {
        // One last look: it may have landed in the final blocks.
        const last = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true }).catch(() => ({ value: [null] }));
        if (last.value[0]?.err) return last.value[0].err;
        if (last.value[0]?.confirmationStatus) return null;
        throw Object.assign(new Error("block height exceeded"), { signature });
      }
      connection.sendRawTransaction(wire, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    }
    if (Date.now() - started > 120_000) throw Object.assign(new Error("Timed out waiting for confirmation. Check the transaction on Solscan before retrying."), { signature });
  }
}

export interface VerifiedDeltas {
  collateralDelta: number;
  outcomeDelta: number;
  slot: number;
  blockTime: number | null;
}

/** Read the confirmed tx and compute the owner's actual token balance changes. */
export async function verifyDeltas(connection: Connection, signature: string, owner: PublicKey, outcomeMint?: PublicKey): Promise<VerifiedDeltas | null> {
  for (let i = 0; i < 6; i++) {
    const tx = await connection.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (tx?.meta) {
      const o = owner.toBase58();
      const delta = (mint: string) => {
        const pre = tx.meta!.preTokenBalances?.filter((b) => b.owner === o && b.mint === mint).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0) ?? 0;
        const post = tx.meta!.postTokenBalances?.filter((b) => b.owner === o && b.mint === mint).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0) ?? 0;
        return post - pre;
      };
      return {
        collateralDelta: delta(COLLATERAL_MINT.toBase58()),
        outcomeDelta: outcomeMint ? delta(outcomeMint.toBase58()) : 0,
        slot: tx.slot,
        blockTime: tx.blockTime ?? null,
      };
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  return null;
}

export async function executeSwap(args: {
  connection: Connection;
  signer: AppSigner;
  market: PublicKey;
  direction: SwapDirection;
  amountInRaw: number;
  minOutputRaw: number;
  creatorAuthority?: PublicKey;
  onStage: (s: TxStage, extra?: { signature?: string }) => void;
}): Promise<string> {
  const { connection, signer, market, direction, amountInRaw, minOutputRaw, creatorAuthority, onStage } = args;
  if (!Number.isInteger(amountInRaw) || amountInRaw <= 0) throw new Error("Invalid amount");
  if (!Number.isInteger(minOutputRaw) || minOutputRaw <= 0) throw new Error("Invalid minimum output");
  onStage("building");
  const client = readClient(connection);
  const owner = signer.publicKey;
  const feePayer = await pickFeePayer(connection, owner);
  const payer = feePayer ?? owner;
  const yesMint = client.yesMint(market);
  const noMint = client.noMint(market);
  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: HEAVY_CU }),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(COLLATERAL_MINT, owner), owner, COLLATERAL_MINT),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(yesMint, owner), owner, yesMint),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(noMint, owner), owner, noMint),
    await client.ix.swap({ signer: owner, market, direction, amountIn: amountInRaw, minOutput: minOutputRaw, creatorAuthority }),
  ];
  return buildAndSend(connection, signer, ixs, onStage, feePayer);
}

export async function executeClaim(args: {
  connection: Connection;
  signer: AppSigner;
  market: PublicKey;
  onStage: (s: TxStage, extra?: { signature?: string }) => void;
}): Promise<string> {
  const { connection, signer, market, onStage } = args;
  onStage("building");
  const client = readClient(connection);
  const owner = signer.publicKey;
  const feePayer = await pickFeePayer(connection, owner);
  const payer = feePayer ?? owner;
  const yesMint = client.yesMint(market);
  const noMint = client.noMint(market);
  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(COLLATERAL_MINT, owner), owner, COLLATERAL_MINT),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(yesMint, owner), owner, yesMint),
    createAssociatedTokenAccountIdempotentInstruction(payer, getAssociatedTokenAddressSync(noMint, owner), owner, noMint),
    await client.ix.claimWinnings({ signer: owner, market }),
  ];
  return buildAndSend(connection, signer, ixs, onStage, feePayer);
}

/** Fresh on-chain read of one market right before trading (never trade on a cached quote). */
export async function fetchFreshMarket(connection: Connection, market: PublicKey) {
  return readClient(connection).fetchMarket(market);
}

export function outcomeMintFor(connection: Connection, market: PublicKey, side: "yes" | "no") {
  const c = readClient(connection);
  return side === "yes" ? c.yesMint(market) : c.noMint(market);
}
