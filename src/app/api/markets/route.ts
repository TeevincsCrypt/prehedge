import { NextResponse } from "next/server";
import { getMarkets } from "@/lib/markets/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getMarkets();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=45" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `Could not load pm-AMM markets from Solana RPC: ${msg}` }, { status: 502 });
  }
}
