import { describe, expect, it } from "vitest";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PM_AMM_PROGRAM_ID } from "@/lib/config";
import { CLAIM_DISC, SWAP_DISC, checkSponsorable } from "./sponsor-policy";

const sponsor = Keypair.generate().publicKey;
const user = Keypair.generate().publicKey;
const mint = Keypair.generate().publicKey;
const bh = "11111111111111111111111111111111";

function pmIx(disc: Uint8Array, signer = user, extra: PublicKey[] = []) {
  return new TransactionInstruction({
    programId: PM_AMM_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: true }, ...extra.map((p) => ({ pubkey: p, isSigner: false, isWritable: true }))],
    data: Buffer.concat([Buffer.from(disc), Buffer.alloc(17)]),
  });
}
function tx(...ixs: TransactionInstruction[]) {
  const t = new Transaction({ feePayer: sponsor, recentBlockhash: bh });
  t.add(...ixs);
  return t;
}
const ata = () => createAssociatedTokenAccountIdempotentInstruction(sponsor, getAssociatedTokenAddressSync(mint, user), user, mint);

describe("sponsor policy", () => {
  it("accepts a normal sponsored swap", () => {
    const r = checkSponsorable(tx(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ata(), pmIx(SWAP_DISC)), sponsor);
    expect(r.ok).toBe(true);
  });
  it("accepts a claim", () => {
    expect(checkSponsorable(tx(ata(), pmIx(CLAIM_DISC)), sponsor).ok).toBe(true);
  });
  it("rejects a SOL transfer from the sponsor", () => {
    const steal = SystemProgram.transfer({ fromPubkey: sponsor, toPubkey: user, lamports: 1e9 });
    expect(checkSponsorable(tx(steal, pmIx(SWAP_DISC)), sponsor).ok).toBe(false);
  });
  it("rejects other pm-AMM instructions (e.g. create market)", () => {
    expect(checkSponsorable(tx(pmIx(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]))), sponsor).ok).toBe(false);
  });
  it("rejects sponsor as trader or inside the pm-AMM accounts", () => {
    expect(checkSponsorable(tx(pmIx(SWAP_DISC, sponsor)), sponsor).ok).toBe(false);
    expect(checkSponsorable(tx(pmIx(SWAP_DISC, user, [sponsor])), sponsor).ok).toBe(false);
  });
  it("rejects priority fees", () => {
    expect(checkSponsorable(tx(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000_000 }), pmIx(SWAP_DISC)), sponsor).ok).toBe(false);
  });
  it("rejects ATAs for someone else", () => {
    const other = Keypair.generate().publicKey;
    const bad = createAssociatedTokenAccountIdempotentInstruction(sponsor, getAssociatedTokenAddressSync(mint, other), other, mint);
    expect(checkSponsorable(tx(bad, pmIx(SWAP_DISC)), sponsor).ok).toBe(false);
  });
  it("rejects when the fee payer is not the sponsor", () => {
    const t = new Transaction({ feePayer: user, recentBlockhash: bh }).add(pmIx(SWAP_DISC));
    expect(checkSponsorable(t, sponsor).ok).toBe(false);
  });
});
