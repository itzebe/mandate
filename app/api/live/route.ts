import { NextResponse } from "next/server";
import { createPublicClient, formatUnits, http } from "viem";
import { baseSepolia } from "viem/chains";
import artifacts from "../../../lib/generated/artifacts.json";
import { getTokens } from "../../../lib/tokens";

export const runtime = "nodejs";
export const maxDuration = 30;

const ACCOUNT = "0x61BE598fFDA308D95264f7A2A20Bd71FEe4B78d8" as const;
const RPC = "https://sepolia.base.org";
const ABI = (artifacts as Record<string, { abi: any[] }>).MandateAccount.abi;

export async function GET() {
  try {
    const client = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
    const [owner, agent, mandateRaw, dailySpent, totalNotional, allowedTokens, blockNumber] = await Promise.all([
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "owner" }),
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "agent" }),
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "mandate" }),
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "dailySpent" }),
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "totalNotional" }),
      client.readContract({ address: ACCOUNT, abi: ABI, functionName: "allowedTokens" }),
      client.getBlockNumber(),
    ]);

    const m = mandateRaw as readonly [bigint, bigint, bigint, bigint, number, boolean];
    let byAddr = new Map<string, { symbol: string; name: string }>();
    try {
      const { tokens } = await getTokens();
      byAddr = new Map(tokens.map((t) => [t.address.toLowerCase(), { symbol: t.symbol, name: t.name }]));
    } catch {}

    const ERC20 = [
      { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
      { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
    ] as const;
    const allowlist = await Promise.all(
      (allowedTokens as readonly string[]).map(async (address) => {
        const meta = byAddr.get(address.toLowerCase());
        let symbol = meta?.symbol;
        if (!symbol) {
          try {
            symbol = await client.readContract({
              address: address as `0x${string}`,
              abi: ERC20,
              functionName: "symbol",
            });
          } catch {}
        }
        return { address, symbol: symbol ?? `${address.slice(0, 6)}…`, name: meta?.name ?? "Tokenized stock" };
      })
    );

    const first = (allowedTokens as readonly string[])[0];
    const usdcBal = (await client.readContract({
      address: "0xd3b8cf8f270C28E117E2a58eBCd48368C69eB8bb",
      abi: ERC20,
      functionName: "balanceOf",
      args: [ACCOUNT],
    })) as bigint;
    const stockBal = first
      ? ((await client.readContract({
          address: first as `0x${string}`,
          abi: ERC20,
          functionName: "balanceOf",
          args: [ACCOUNT],
        })) as bigint)
      : 0n;

    return NextResponse.json({
      chain: "Base Sepolia",
      chainId: 84532,
      account: ACCOUNT,
      owner,
      agent,
      blockNumber: Number(blockNumber),
      mandate: {
        expiry: Number(m[0]),
        perTxCapUsdc: Number(formatUnits(m[1], 6)),
        dailyCapUsdc: Number(formatUnits(m[2], 6)),
        portfolioCapUsdc: Number(formatUnits(m[3], 6)),
        maxWeightBps: Number(m[4]),
        revoked: m[5],
      },
      dailySpentUsdc: Number(formatUnits(dailySpent as bigint, 6)),
      totalNotionalUsdc: Number(formatUnits(totalNotional as bigint, 6)),
      balances: {
        usdc: Number(formatUnits(usdcBal, 6)),
        stock: Number(formatUnits(stockBal, 8)),
        stockSymbol: allowlist[0]?.symbol ?? "TSLAc",
      },
      allowlist,
    });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
