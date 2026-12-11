import { NextResponse } from "next/server";
import { runSimulation } from "../../../lib/evm";
import { getLiveQuotes } from "../../../lib/quote";
import type { Action, MandateInput, Token } from "../../../lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const num = (v: any, lo: number, hi: number) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`value out of range: ${v}`);
  return n;
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const m = body.mandate as MandateInput;
    const mandate: MandateInput = {
      perTxCapUsdc: num(m?.perTxCapUsdc, 0.01, 100000),
      dailyCapUsdc: num(m?.dailyCapUsdc, 0.01, 100000),
      portfolioCapUsdc: num(m?.portfolioCapUsdc, 0, 1000000),
      maxWeightBps: Math.round(num(m?.maxWeightBps, 0, 10000)),
      expiryDays: Math.round(num(m?.expiryDays, 0, 365)),
    };
    if (mandate.perTxCapUsdc > mandate.dailyCapUsdc) throw new Error("per-trade cap cannot exceed daily cap");

    const allowlist = (body.allowlist as Token[]) ?? [];
    if (!Array.isArray(allowlist) || allowlist.length < 1 || allowlist.length > 8) throw new Error("allowlist must have 1–8 tokens");
    const cleanAllow: Token[] = allowlist.map((t) => {
      if (!/^0x[0-9a-fA-F]{40}$/.test(String(t.address))) throw new Error("bad token address");
      return { address: t.address, symbol: String(t.symbol).slice(0, 12), name: String(t.name ?? t.symbol).slice(0, 64), decimals: 8 };
    });

    const actions = (body.actions as Action[]) ?? [];
    if (!Array.isArray(actions) || actions.length < 1 || actions.length > 14) throw new Error("actions must be 1–14");
    const cleanActions: Action[] = actions.map((a) => {
      if (a.type === "revoke") return { type: "revoke" };
      if (a.type !== "buy") throw new Error("bad action type");
      if (!/^0x[0-9a-fA-F]{40}$/.test(String(a.token))) throw new Error("bad action token");
      return { type: "buy", token: String(a.token), usdc: num(a.usdc, 0, 100000), symbol: a.symbol ? String(a.symbol).slice(0, 12) : undefined };
    });

    const live = await getLiveQuotes(cleanAllow, Math.min(mandate.perTxCapUsdc, 5));
    const prices: Record<string, number> = {};
    for (const q of live) if (q.priceUsd) prices[q.symbol] = q.priceUsd;

    const result = await runSimulation({
      mandate,
      allowlist: cleanAllow,
      actions: cleanActions,
      fundUsdc: Math.min(100000, Math.max(10, Number(body.fundUsdc ?? 1000))),
      prices,
    });
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
