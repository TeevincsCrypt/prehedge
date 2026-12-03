import { NextResponse } from "next/server";
import { CLUSTER, PUBLIC_RPC } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Browser → Solana JSON-RPC relay.
 *
 * Solana's public mainnet endpoint answers "403 Access forbidden" to browser requests, and a
 * dedicated RPC URL usually embeds an API key. This route forwards the browser's calls to the
 * server-side RPC_URL so the key never ships to the client. Only the read / send methods the app
 * uses are allowed (no getProgramAccounts, no subscriptions), bodies are capped, and each IP is
 * rate-limited (best-effort: in-memory per server instance).
 */
const UPSTREAM = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC[CLUSTER];

const ALLOWED = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getTokenAccountsByOwner",
  "getParsedTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getLatestBlockhash",
  "getBlockHeight",
  "getSlot",
  "getGenesisHash",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getSignatureStatuses",
  "getSignaturesForAddress",
  "getTransaction",
  "simulateTransaction",
  "sendTransaction",
]);

const MAX_BODY = 64 * 1024;
const MAX_BATCH = 25;
const PER_IP_PER_MIN = 240;
const hits = new Map<string, number[]>();

function rpcError(id: unknown, message: string, status: number) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message } }, { status });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return rpcError(null, "Request too large", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rpcError(null, "Invalid JSON", 400);
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > MAX_BATCH) return rpcError(null, "Invalid batch size", 400);
  for (const c of calls) {
    const method = (c as { method?: unknown })?.method;
    if (typeof method !== "string" || !ALLOWED.has(method))
      return rpcError((c as { id?: unknown })?.id, `Method not allowed through the PRE-HEDGE relay: ${String(method)}`, 403);
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length + calls.length > PER_IP_PER_MIN) return rpcError(null, "Rate limit reached, slow down", 429);
  hits.set(ip, [...recent, ...calls.map(() => now)]);
  if (hits.size > 5000) hits.clear();

  try {
    const r = await fetch(UPSTREAM, { method: "POST", headers: { "content-type": "application/json" }, body: raw, cache: "no-store" });
    return new NextResponse(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
  } catch {
    return rpcError(null, "Upstream RPC unreachable", 502);
  }
}
