/**
 * Fee-sponsorship policy (devnet). The sponsor co-signs a transaction ONLY as fee payer and
 * associated-token-account rent payer, and only if the transaction does nothing else.
 *
 * Allowed instructions (and nothing else):
 *   - ComputeBudget SetComputeUnitLimit (no priority fee — that would spend the sponsor's SOL)
 *   - Associated Token Account Create / CreateIdempotent, for accounts OWNED BY THE USER
 *   - exactly one pm-AMM `swap` or `claim_winnings`, signed by the user, not touching the sponsor
 * Pure and unit-tested (sponsor-policy.test.ts).
 */
import { ComputeBudgetProgram, PublicKey, Transaction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PM_AMM_PROGRAM_ID } from "@/lib/config";

export const SWAP_DISC = Uint8Array.from([248, 198, 158, 145, 225, 117, 135, 200]);
export const CLAIM_DISC = Uint8Array.from([161, 215, 24, 59, 14, 236, 242, 221]);

const eq = (a: Uint8Array, b: Uint8Array) => a.length >= b.length && b.every((x, i) => a[i] === x);

export type PolicyResult = { ok: true; user: PublicKey; kind: "swap" | "claim" } | { ok: false; reason: string };

export function checkSponsorable(tx: Transaction, sponsor: PublicKey): PolicyResult {
  if (!tx.feePayer || !tx.feePayer.equals(sponsor)) return { ok: false, reason: "fee payer must be the sponsor" };
  if (!tx.recentBlockhash) return { ok: false, reason: "missing blockhash" };
  if (tx.instructions.length === 0 || tx.instructions.length > 6) return { ok: false, reason: "unexpected instruction count" };

  const pm = tx.instructions.filter((ix) => ix.programId.equals(PM_AMM_PROGRAM_ID));
  if (pm.length !== 1) return { ok: false, reason: "exactly one pm-AMM instruction required" };
  const main = pm[0];
  const kind = eq(main.data, SWAP_DISC) ? "swap" : eq(main.data, CLAIM_DISC) ? "claim" : null;
  if (!kind) return { ok: false, reason: "only pm-AMM swap or claim_winnings can be sponsored" };
  const userMeta = main.keys[0];
  if (!userMeta?.isSigner) return { ok: false, reason: "pm-AMM signer missing" };
  const user = userMeta.pubkey;
  if (user.equals(sponsor)) return { ok: false, reason: "sponsor cannot be the trader" };
  if (main.keys.some((k) => k.pubkey.equals(sponsor))) return { ok: false, reason: "sponsor must not appear in the pm-AMM instruction" };

  for (const ix of tx.instructions) {
    if (ix === main) continue;
    if (ix.programId.equals(ComputeBudgetProgram.programId)) {
      if (ix.data[0] !== 2) return { ok: false, reason: "only SetComputeUnitLimit is allowed" };
      continue;
    }
    if (ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)) {
      // data: [] or [0] = Create, [1] = CreateIdempotent. Keys: payer, ata, owner, mint, system, token
      if (!(ix.data.length === 0 || (ix.data.length === 1 && (ix.data[0] === 0 || ix.data[0] === 1))))
        return { ok: false, reason: "only ATA create is allowed" };
      const owner = ix.keys[2]?.pubkey;
      if (!owner || !owner.equals(user)) return { ok: false, reason: "ATAs must belong to the trader" };
      continue;
    }
    return { ok: false, reason: `program ${ix.programId.toBase58()} not allowed` };
  }
  // the sponsor must only ever sign as fee payer / ATA payer
  for (const ix of tx.instructions) {
    for (const [i, k] of ix.keys.entries()) {
      if (!k.pubkey.equals(sponsor)) continue;
      const isAtaPayer = ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) && i === 0;
      if (!isAtaPayer) return { ok: false, reason: "sponsor used outside fee/rent payment" };
    }
  }
  return { ok: true, user, kind };
}
