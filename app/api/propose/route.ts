import { NextResponse } from "next/server";
import { getTokens } from "../../../lib/tokens";
import { propose } from "../../../lib/propose";
import type { MandateInput, Token } from "../../../lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const brief = String(body.brief ?? "").slice(0, 600);
    const mandate = body.mandate as MandateInput;
    if (!brief) throw new Error("brief required");
    if (!mandate) throw new Error("mandate required");

    const { tokens } = await getTokens();
    const byAddr = new Map(tokens.map((t) => [t.address.toLowerCase(), t]));
    const picked: Token[] = (body.allowlist as any[]).map((a) => {
      const t = byAddr.get(String(a.address).toLowerCase());
      return t ?? { address: a.address, symbol: a.symbol ?? "?", name: a.name ?? "?", decimals: 8 };
    });

    const proposal = await propose({ brief, allowlist: picked, universe: tokens, mandate });
    return NextResponse.json(proposal);
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
