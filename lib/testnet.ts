"use client";
import type { PublicClient, WalletClient } from "viem";
import { baseSepolia } from "viem/chains";
import artifacts from "./generated/artifacts.json";

const A = artifacts as Record<string, { abi: any[]; bytecode: string }>;

export const SEPOLIA = {
  chainId: 84532,
  chainIdHex: "0x14a34",
  rpc: "https://base-sepolia-rpc.publicnode.com",
  explorer: "https://sepolia.basescan.org",
};

export const FAUCET = "https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet";

export const LIVE_SEPOLIA = {
  factory: "0x5E81DE1c8cA2aF6384De637753C6eEBC0f39a409",
  usdc: "0xd3b8cf8f270C28E117E2a58eBCd48368C69eB8bb",
  router: "0x1da8a1C69FA9a60b6fd0136053870ac453311380",
  account: "0x61BE598fFDA308D95264f7A2A20Bd71FEe4B78d8",
  tsla: "0x88748B4713047930692Ac44e54fef8d29Cc2C014",
  fundTx: "0x921ebb1ff08539dafdcd80700070cb5aad5d69bb42176fd40ae0fd489e358ab3",
  buyTx: "0x68910cec44f3eba85b36acb7949902f227f7832ff9ed6af21a75c82228e1e08f",
} as const;

export type TestnetStack = {
  chainId: number;
  factory: string;
  usdc: string;
  router: string;
  account: string;
  tokens: { address: string; symbol: string }[];
  factoryTx?: string;
  accountTx?: string;
};

const KEY = "mandate.testnet.v1";

export function loadTestnet(): TestnetStack | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TestnetStack) : null;
  } catch {
    return null;
  }
}

export function saveTestnet(s: TestnetStack) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export function clearTestnet() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {}
}

export async function deployTestnetStack({
  wallet,
  pub,
  account,
  mandate,
  allowlist,
  prices,
}: {
  wallet: WalletClient;
  pub: PublicClient;
  account: `0x${string}`;
  mandate: { perTxCapUsdc: number; dailyCapUsdc: number; portfolioCapUsdc: number; maxWeightBps: number; expiryDays: number };
  allowlist: { symbol: string }[];
  prices: Record<string, number>;
}): Promise<TestnetStack> {
  const symbols = allowlist.map((t) => t.symbol);
  const pricesUsd8 = allowlist.map((t) => BigInt(Math.max(1, Math.round((prices[t.symbol] ?? 1) * 1e8))));

  const factoryHash = await wallet.deployContract({
    abi: A.TestnetFactory.abi,
    bytecode: A.TestnetFactory.bytecode as `0x${string}`,
    args: [account, symbols, pricesUsd8],
    account: wallet.account ?? account,
    chain: baseSepolia,
  });
  const fr = await pub.waitForTransactionReceipt({ hash: factoryHash });
  const factory = fr.contractAddress;
  if (!factory) throw new Error("factory deploy failed");

  const usdc = (await pub.readContract({
    address: factory,
    abi: A.TestnetFactory.abi,
    functionName: "usdc",
  })) as `0x${string}`;
  const router = (await pub.readContract({
    address: factory,
    abi: A.TestnetFactory.abi,
    functionName: "router",
  })) as `0x${string}`;

  const tokens: { address: string; symbol: string }[] = [];
  for (let i = 0; i < allowlist.length; i++) {
    const addr = (await pub.readContract({
      address: factory,
      abi: A.TestnetFactory.abi,
      functionName: "tokens",
      args: [BigInt(i)],
    })) as string;
    tokens.push({ address: addr, symbol: allowlist[i].symbol });
  }

  const now = Math.floor(Date.now() / 1000);
  const expiry = mandate.expiryDays > 0 ? BigInt(now + mandate.expiryDays * 86400) : 0n;
  const usdc6 = (n: number) => BigInt(Math.round(n * 1e6));

  const accountHash = await wallet.deployContract({
    abi: A.MandateAccount.abi,
    bytecode: A.MandateAccount.bytecode as `0x${string}`,
    args: [
      usdc,
      router,
      account,
      [
        expiry,
        usdc6(mandate.perTxCapUsdc),
        usdc6(mandate.dailyCapUsdc),
        usdc6(mandate.portfolioCapUsdc),
        Math.round(mandate.maxWeightBps),
        false,
      ],
      tokens.map((t) => t.address),
      tokens.map(() => 10),
    ],
    account: wallet.account ?? account,
    chain: baseSepolia,
  });
  const ar = await pub.waitForTransactionReceipt({ hash: accountHash });
  if (!ar.contractAddress) throw new Error("account deploy failed");

  return { chainId: SEPOLIA.chainId, factory, usdc, router, account: ar.contractAddress, tokens, factoryTx: factoryHash, accountTx: accountHash };
}
