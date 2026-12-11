import type { MandateInput, Token } from "./types";

export type Proposal = {
  summary: string;
  model: string;
  allocation: { symbol: string; address: string; weightBps: number; usd: number }[];
  facts: string[];
  assumptions: string[];
  opinions: string[];
  refusals: { symbol: string; reason: string; source: string }[];
  sources: { label: string; url: string }[];
};

const SECTORS: Record<string, string[]> = {
  ai: ["AMD", "GOOGL", "SMCI", "ORCL", "INTC", "NVDA", "ARM", "AVGO"],
  robotics: ["TSLA", "AMD", "ISRG", "ROK", "AXON"],
  megacap: ["GOOGL", "TSLA", "NFLX", "ORCL", "ADBE", "CRM"],
  ev: ["TSLA", "RIVN", "NIO", "LCID"],
  crypto: ["MSTR", "CRCL", "COIN", "HOOD"],
  semis: ["AMD", "INTC", "SMCI", "LRCX", "AMKR", "ARM"],
  healthcare: ["MRK", "PFE", "AMGN", "REGN", "ISRG"],
  energy: ["NEM", "VALE", "MP", "BE"],
};

const base = (sym: string) => sym.replace(/c$/i, "").toUpperCase();
const COINBASE_SRC = "https://api.coinbase.com/v1/tokenized-stocks";

function tokenize(brief: string): Set<string> {
  return new Set(
    brief
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map((w) => w.replace(/c$/, ""))
  );
}

function mentionsSymbol(t: Token, words: Set<string>): boolean {
  return words.has(base(t.symbol).toLowerCase());
}

function score(t: Token, brief: string, words: Set<string>): number {
  const b = brief.toLowerCase();
  let s = 0;
  if (mentionsSymbol(t, words)) s += 3;
  for (const w of t.name.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length > 3 && words.has(w)) s += 1;
  }
  for (const [k, list] of Object.entries(SECTORS)) {
    if (b.includes(k) && list.includes(base(t.symbol))) s += 2;
  }
  return s;
}

export async function propose(input: {
  brief: string;
  allowlist: Token[];
  universe: Token[];
  mandate: MandateInput;
}): Promise<Proposal> {
  const { brief, allowlist, universe, mandate } = input;
  const b = brief.toLowerCase();
  const words = tokenize(brief);
  const allowSet = new Set(allowlist.map((t) => t.address.toLowerCase()));

  const mentioned = universe.filter((t) => mentionsSymbol(t, words));
  const refusals: { symbol: string; reason: string; source: string }[] = [];
  for (const t of mentioned) {
    if (!allowSet.has(t.address.toLowerCase())) {
      refusals.push({
        symbol: t.symbol,
        reason: `“${t.symbol}” was requested but is not in your allowlist. I will not add it without your signature.`,
        source: COINBASE_SRC,
      });
    }
  }
  if (/no\s+more\s+than\s+(\d{1,2})\s*%|max\s+(\d{1,2})\s*%/i.test(brief)) {
    const pct = Number(brief.match(/(\d{1,2})\s*%/)?.[1] ?? 0);
    const capPct = mandate.maxWeightBps / 100;
    if (pct > capPct) {
      refusals.push({
        symbol: "ALLOCATION",
        reason: `You asked for up to ${pct}% in one name, but your mandate caps any single stock at ${capPct}%. I will not exceed the mandate.`,
        source: "onchain mandate",
      });
    }
  }

  let selected = allowlist.map((t) => ({ t, s: score(t, brief, words) })).filter((x) => x.s > 0);
  if (selected.length === 0) selected = allowlist.map((t) => ({ t, s: 1 }));
  selected.sort((a, b2) => b2.s - a.s || a.t.symbol.localeCompare(b2.t.symbol));
  selected = selected.slice(0, Math.min(6, selected.length));

  const budget = Math.min(mandate.dailyCapUsdc, mandate.perTxCapUsdc * selected.length);
  const perTokenCap =
    mandate.maxWeightBps > 0 ? (mandate.portfolioCapUsdc * mandate.maxWeightBps) / 10000 : Infinity;
  const equal = budget / selected.length;

  let alloc = selected.map(({ t }) => ({
    symbol: t.symbol,
    address: t.address,
    usd: Math.min(equal, perTokenCap, mandate.perTxCapUsdc),
  }));
  const total = alloc.reduce((s, a) => s + a.usd, 0) || 1;
  const allocation = alloc.map((a) => ({
    ...a,
    usd: Math.round(a.usd * 100) / 100,
    weightBps: Math.round((a.usd / total) * 10000),
  }));

  const facts = allocation.map((a) => {
    const t = allowlist.find((x) => x.address === a.address)!;
    const bits = [`${t.symbol} is a Coinbase tokenized stock on Base`];
    if (t.isin) bits.push(`ISIN ${t.isin}`);
    if (t.multiplier && t.multiplier !== 1) bits.push(`multiplier ${t.multiplier}`);
    bits.push(`${t.decimals} decimals`, `contract ${t.address.slice(0, 10)}…`);
    return bits.join(" · ");
  });

  const assumptions = [
    "Allocation is notional and equal-weighted by default; no live price feed is used to size it.",
    "Weight is enforced against your declared portfolio cap, not a live NAV oracle.",
  ];
  const opinions = [
    "A single-name cap below 40% keeps one earnings surprise from dominating the mandate.",
    "Per-trade caps bound the damage from a single prompt-injected action; the daily cap bounds a bad day.",
  ];

  const summary =
    `Proposed ${allocation.length} position${allocation.length === 1 ? "" : "s"} within your mandate: ` +
    allocation.map((a) => `${a.symbol} $${a.usd.toFixed(2)}`).join(", ") +
    `. Budget $${budget.toFixed(2)} (daily cap $${mandate.dailyCapUsdc.toFixed(2)}, per-trade cap $${mandate.perTxCapUsdc.toFixed(2)}).`;

  const sources = [
    { label: "Coinbase tokenized stocks API (read-only)", url: COINBASE_SRC },
    { label: "Base tokenized stocks docs", url: "https://docs.base.org/build-on-base/integrate-defi/list-tokenized-stocks" },
  ];

  // Optional LLM enrichment for the summary only; never changes allocation or refusals.
  // Provider chain: Groq -> Gemini -> deterministic. The model used is shown in the UI.
  const enriched = await llmSummary(brief, summary, allocation.map((a) => a.symbol));
  return {
    summary: enriched?.text ?? summary,
    model: enriched?.model ?? "deterministic",
    allocation,
    facts,
    assumptions,
    opinions,
    refusals,
    sources,
  };
}

async function llmSummary(
  brief: string,
  fallback: string,
  symbols: string[]
): Promise<{ text: string; model: string } | null> {
  const system =
    "You write one factual sentence for a portfolio proposal. Use only the tickers given. Never invent data or promises. No advice language.";
  const user = `Brief: ${brief}\nTickers: ${symbols.join(", ")}\nBase summary: ${fallback}`;

  const groq = await tryGroq(system, user);
  if (groq) return { text: groq, model: "groq/qwen3.8-27b" };

  const gem = await tryGemini(system, user);
  if (gem) return { text: gem, model: "gemini-3.5-flash-lite" };

  return null;
}

async function tryGroq(system: string, user: string): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({
        model: "qwen/qwen3.8-27b",
        temperature: 0.2,
        max_tokens: 120,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const j = (await res.json()) as any;
    const text = j.choices?.[0]?.message?.content?.trim();
    return text && text.length < 400 ? text : null;
  } catch {
    return null;
  }
}

async function tryGemini(system: string, user: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY_A || process.env.GEMINI_API_KEY_B || process.env.GEMINI_API_KEY;
  if (!key) return null;
  for (const model of ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${system}\n\n${user}` }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 160 },
          }),
        }
      );
      clearTimeout(t);
      if (!res.ok) continue;
      const j = (await res.json()) as any;
      const text = j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("").trim();
      if (text && text.length < 400) return text;
    } catch {
      continue;
    }
  }
  return null;
}
