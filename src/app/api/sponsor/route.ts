import { NextResponse } from "next/server";
import { Connection, Keypair, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { CLUSTER, PUBLIC_RPC } from "@/lib/config";
import { checkSponsorable } from "@/lib/sponsor-policy";

export const dynamic = "force-dynamic";

/**
 * Devnet fee sponsorship. Co-signs ONLY as fee payer / ATA rent payer for pm-AMM swap & claim
 * transactions that pass the policy in sponsor-policy.ts. Disabled unless SPONSOR_SECRET_KEY is set,
 * and never enabled on mainnet.
 */
function sponsorKey(): Keypair | null {
  const raw = process.env.SPONSOR_SECRET_KEY;
  if (!raw || CLUSTER !== "devnet") return null;
  try {
    const t = raw.trim();
    return Keypair.fromSecretKey(t.startsWith("[") ? Uint8Array.from(JSON.parse(t)) : bs58.decode(t));
  } catch {
    return null;
  }
}

const RPC = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC[CLUSTER];
const MIN_SPONSOR_LAMPORTS = 20_000_000;
const PER_USER_PER_HOUR = 40;
const hits = new Map<string, number[]>();

export async function GET() {
  const kp = sponsorKey();
  if (!kp) return NextResponse.json({ enabled: false });
  const bal = await new Connection(RPC, "confirmed").getBalance(kp.publicKey).catch(() => 0);
  return NextResponse.json({ enabled: bal >= MIN_SPONSOR_LAMPORTS, publicKey: kp.publicKey.toBase58(), balanceSol: bal / 1e9 });
}

export async function POST(req: Request) {
  const kp = sponsorKey();
  if (!kp) return NextResponse.json({ error: "Fee sponsorship is not configured" }, { status: 503 });
  let tx: Transaction;
  try {
    const { transaction } = (await req.json()) as { transaction?: string };
    if (!transaction || transaction.length > 3000) throw new Error("bad body");
    tx = Transaction.from(Buffer.from(transaction, "base64"));
  } catch {
    return NextResponse.json({ error: "Invalid transaction" }, { status: 400 });
  }
  const verdict = checkSponsorable(tx, kp.publicKey);
  if (!verdict.ok) return NextResponse.json({ error: `Not sponsorable: ${verdict.reason}` }, { status: 403 });

  const key = verdict.user.toBase58();
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_USER_PER_HOUR) return NextResponse.json({ error: "Sponsorship rate limit reached, try later" }, { status: 429 });
  hits.set(key, [...recent, now]);

  tx.partialSign(kp);
  return NextResponse.json({ transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64") });
}
