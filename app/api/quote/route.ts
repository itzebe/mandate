import { NextResponse } from "next/server";
import { getLiveQuotes, SLIPSTREAM_FACTORY, SLIPSTREAM_ROUTER, USDC } from "../../../lib/quote";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const tokens = (body.tokens ?? []) as { address: string; symbol: string }[];
    if (!Array.isArray(tokens) || tokens.length > 8) throw new Error("tokens must be an array of ≤8");
    for (const t of tokens) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(String(t.address))) throw new Error("bad token address");
    }
    const usdcIn = Math.min(1000, Math.max(0.01, Number(body.usdcIn ?? 5)));
    const quotes = await getLiveQuotes(tokens, usdcIn);
    return NextResponse.json({
      quotes,
      usdcIn,
      venue: { name: "Aerodrome Slipstream", router: SLIPSTREAM_ROUTER, factory: SLIPSTREAM_FACTORY, usdc: USDC },
    });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
