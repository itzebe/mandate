import { createPublicClient, getAddress, http, parseAbi, type Address } from "viem";
import { base } from "viem/chains";

export const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as Address;
// Aerodrome Slipstream on Base: router + pool factory used by MandateAccount.
export const SLIPSTREAM_ROUTER = getAddress("0xbe6d8f0d05cc4be24d5167a3ef062215be6d18a5");
export const SLIPSTREAM_FACTORY = getAddress("0x9cb220581b91b0c83223012fe69688b92ad07a76");

const SPACINGS = [1, 10, 50, 100, 200];
const TTL_MS = 15_000;

const client = createPublicClient({
  chain: base,
  transport: http(process.env.BASE_RPC_URL ?? "https://base-rpc.publicnode.com"),
});

const factoryAbi = parseAbi(["function getPool(address,address,int24) view returns (address)"]);
const poolAbi = parseAbi([
  "function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function tickSpacing() view returns (int24)",
  "function liquidity() view returns (uint128)",
]);

export type LiveQuote = {
  address: string;
  symbol: string;
  pool: string | null;
  tickSpacing: number | null;
  priceUsd: number | null;
  amountOut: number | null;
  minOut: string | null;
  source: "slipstream-base";
};

const cache = new Map<string, { at: number; q: LiveQuote }>();

export async function getLiveQuote(
  token: { address: string; symbol: string },
  usdcIn = 5
): Promise<LiveQuote> {
  const key = `${token.address.toLowerCase()}:${usdcIn}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.q;

  let tokenAddr: Address;
  try {
    tokenAddr = getAddress(token.address.toLowerCase() as Address);
  } catch {
    return { address: token.address, symbol: token.symbol, pool: null, tickSpacing: null, priceUsd: null, amountOut: null, minOut: null, source: "slipstream-base" };
  }
  const usdc = getAddress(USDC);

  const empty: LiveQuote = {
    address: token.address,
    symbol: token.symbol,
    pool: null,
    tickSpacing: null,
    priceUsd: null,
    amountOut: null,
    minOut: null,
    source: "slipstream-base",
  };

  const candidates: { pool: Address; sqrtP: number; usdcIs0: boolean; liq: bigint; ts: number }[] = [];

  for (const spacing of SPACINGS) {
    try {
      const pool = await client.readContract({
        address: SLIPSTREAM_FACTORY,
        abi: factoryAbi,
        functionName: "getPool",
        args: [usdc, tokenAddr, spacing],
      });
      if (!pool || pool === "0x0000000000000000000000000000000000000000") continue;

      const poolAddr = getAddress(pool);
      const [slot0, token0, ts, liq] = await Promise.all([
        client.readContract({ address: poolAddr, abi: poolAbi, functionName: "slot0" }),
        client.readContract({ address: poolAddr, abi: poolAbi, functionName: "token0" }),
        client.readContract({ address: poolAddr, abi: poolAbi, functionName: "tickSpacing" }),
        client.readContract({ address: poolAddr, abi: poolAbi, functionName: "liquidity" }),
      ]);
      candidates.push({
        pool: poolAddr,
        sqrtP: Number(slot0[0]) / 2 ** 96,
        usdcIs0: String(token0).toLowerCase() === usdc.toLowerCase(),
        liq: liq as bigint,
        ts: Number(ts),
      });
    } catch (e: any) {
      console.error("quote error", token.symbol, spacing, e?.shortMessage || e?.message);
    }
  }

  if (candidates.length) {
    candidates.sort((a, b) => (b.liq > a.liq ? 1 : b.liq < a.liq ? -1 : 0));
    const c = candidates[0];
    const priceRaw = c.sqrtP * c.sqrtP;
    const priceUsd = c.usdcIs0 ? 100 / priceRaw : priceRaw * 100;
    if (Number.isFinite(priceUsd) && priceUsd > 0) {
      const amountOut = usdcIn / priceUsd;
      const q: LiveQuote = {
        address: token.address,
        symbol: token.symbol,
        pool: c.pool,
        tickSpacing: c.ts,
        priceUsd,
        amountOut,
        minOut: (amountOut * 0.97).toFixed(8),
        source: "slipstream-base",
      };
      cache.set(key, { at: Date.now(), q });
      return q;
    }
  }

  cache.set(key, { at: Date.now(), q: empty });
  return empty;
}

export async function getLiveQuotes(
  tokens: { address: string; symbol: string }[],
  usdcIn = 5
): Promise<LiveQuote[]> {
  const out: LiveQuote[] = [];
  for (const t of tokens.slice(0, 8)) out.push(await getLiveQuote(t, usdcIn));
  return out;
}
