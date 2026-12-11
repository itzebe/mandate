import type { Token } from "./types";

const API = "https://api.coinbase.com/v1/tokenized-stocks";

// Real 0xb200-prefixed contracts, used only if the live API is unreachable.
const FALLBACK: Token[] = [
  { address: "0xb2000000000000000000001e800a7f5189430cD0", symbol: "TSLAc", name: "Tesla, Inc.", decimals: 8 },
  { address: "0xb2000000000000000000002D0BA3164cc74f58B7", symbol: "GOOGLc", name: "Alphabet Inc. Class A", decimals: 8 },
  { address: "0xB2000000000000000000000d8Ce462E99ee7A47B", symbol: "AMDc", name: "Advanced Micro Devices, Inc.", decimals: 8 },
  { address: "0xb20000000000000000000058B8c947e44011dFE6", symbol: "NFLXc", name: "Netflix, Inc.", decimals: 8 },
  { address: "0xb200000000000000000000000D3176ee4af1102d", symbol: "RKTc", name: "Rocket Companies, Inc.", decimals: 8 },
  { address: "0xB2000000000000000000004AFF16039bA04bdFBc", symbol: "INTCc", name: "Intel Corporation", decimals: 8 },
  { address: "0xB200000000000000000000347AFbA223D7B6b63C", symbol: "ORCLc", name: "Oracle Corporation", decimals: 8 },
  { address: "0xB20000000000000000000065F11d53A1e442bB84", symbol: "SMCIc", name: "Super Micro Computer, Inc.", decimals: 8 },
  { address: "0xB2000000000000000000004884b426556b92883d", symbol: "MSTRc", name: "Strategy Inc.", decimals: 8 },
  { address: "0xB20000000000000000000019f6E7C675b73C2e4D", symbol: "CRCLc", name: "Circle Internet Group, Inc.", decimals: 8 },
];

let cache: { at: number; tokens: Token[]; source: string } | null = null;
const TTL = 10 * 60 * 1000;

export async function getTokens(): Promise<{ tokens: Token[]; source: string }> {
  if (cache && Date.now() - cache.at < TTL) return { tokens: cache.tokens, source: cache.source };
  try {
    const res = await fetch(API, { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 600 } });
    if (!res.ok) throw new Error("api " + res.status);
    const json = (await res.json()) as { tokens: any[] };
    const tokens: Token[] = json.tokens
      .filter((t) => typeof t.contract_address === "string" && t.contract_address.toLowerCase().startsWith("0xb200"))
      .map((t) => ({
        address: t.contract_address,
        symbol: t.symbol,
        name: t.name,
        decimals: Number(t.decimals ?? 8),
        multiplier: t.multiplier != null ? Number(t.multiplier) : undefined,
        isin: t.isin,
        iconUrl: t.icon_url,
      }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    cache = { at: Date.now(), tokens, source: "coinbase-api" };
    return { tokens, source: "coinbase-api" };
  } catch {
    cache = { at: Date.now(), tokens: FALLBACK, source: "fallback-static" };
    return { tokens: FALLBACK, source: "fallback-static" };
  }
}
