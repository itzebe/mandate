"use client";
import { useEffect, useState } from "react";
import artifacts from "../lib/generated/artifacts.json";
import type { MandateInput, Token } from "../lib/types";
import { deployTestnetStack, loadTestnet, saveTestnet, SEPOLIA, type TestnetStack } from "../lib/testnet";

const A = artifacts as Record<string, { abi: any[]; bytecode: string }>;

const usdcAbi = [
  { name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "transfer", type: "function", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

export default function DeployPanel({ mandate, allowlist }: { mandate: MandateInput; allowlist: Token[] }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [runStatus, setRunStatus] = useState("");
  const [runTx, setRunTx] = useState("");
  const [testnet, setTestnet] = useState<TestnetStack | null>(null);

  useEffect(() => {
    setTestnet(loadTestnet());
  }, []);

  async function connect() {
    const eth = (window as any).ethereum;
    if (!eth) throw new Error("No injected wallet found. Install a browser wallet to continue.");
    const accounts: string[] = await eth.request({ method: "eth_requestAccounts" });
    const account = accounts[0];
    const want = SEPOLIA.chainIdHex;

    const chainId: string = await eth.request({ method: "eth_chainId" });
    if (chainId !== want) {
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: want }] });
      } catch (e: any) {
        if (e?.code === 4902) {
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: want,
                chainName: "Base Sepolia",
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: [SEPOLIA.rpc],
                blockExplorerUrls: [SEPOLIA.explorer],
              },
            ],
          });
        } else throw e;
      }
    }

    const { createWalletClient, createPublicClient, custom, http } = await import("viem");
    const { baseSepolia } = await import("viem/chains");
    const wallet = createWalletClient({ chain: baseSepolia, transport: custom(eth) });
    const pub = createPublicClient({ chain: baseSepolia, transport: http() });
    return { account, wallet, pub };
  }

  async function referencePrices() {
    const qr = await fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tokens: allowlist.map((t) => ({ address: t.address, symbol: t.symbol })),
        usdcIn: mandate.perTxCapUsdc,
      }),
    });
    const qd = await qr.json();
    const prices: Record<string, number> = {};
    for (const q of qd.quotes ?? []) if (q.priceUsd) prices[q.symbol] = q.priceUsd;
    return prices;
  }

  async function deployTestnet() {
    setBusy(true);
    setStatus("Connecting to Base Sepolia…");
    try {
      const { account, wallet, pub } = await connect();
      setStatus("Deploying tUSDC, stock tokens, AMM, and liquidity…");
      const prices = await referencePrices();
      const stack = await deployTestnetStack({
        wallet: wallet as any,
        pub: pub as any,
        account: account as `0x${string}`,
        mandate,
        allowlist,
        prices,
      });
      saveTestnet(stack);
      setTestnet(stack);
      setStatus("Testnet stack deployed. 10,000 tUSDC minted to your wallet.");
    } catch (e: any) {
      setStatus("Error: " + (e?.shortMessage || e?.message || String(e)));
    } finally {
      setBusy(false);
    }
  }

  async function fundAndBuy() {
    setBusy(true);
    setRunStatus("");
    setRunTx("");
    try {
      if (!testnet) throw new Error("Deploy the testnet stack first.");
      const { parseUnits, getAddress } = await import("viem");
      const { account, wallet, pub } = await connect();
      const perTx = parseUnits(String(mandate.perTxCapUsdc), 6);
      const ownerBal = (await pub.readContract({
        address: testnet.usdc as `0x${string}`,
        abi: usdcAbi,
        functionName: "balanceOf",
        args: [account as `0x${string}`],
      })) as bigint;
      if (ownerBal === 0n) throw new Error("No tUSDC. Redeploy the testnet stack.");
      const amount = ownerBal < perTx ? ownerBal : perTx;
      const acctBal = (await pub.readContract({
        address: testnet.usdc as `0x${string}`,
        abi: usdcAbi,
        functionName: "balanceOf",
        args: [testnet.account as `0x${string}`],
      })) as bigint;
      if (acctBal < amount) {
        setRunStatus("Funding the testnet account with tUSDC…");
        const h = await wallet.writeContract({
          address: testnet.usdc as `0x${string}`,
          abi: usdcAbi,
          functionName: "transfer",
          args: [testnet.account as `0x${string}`, amount],
          account: account as `0x${string}`,
        });
        await pub.waitForTransactionReceipt({ hash: h });
      }
      const token = testnet.tokens[0];
      const qr = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokens: [{ address: token.address, symbol: token.symbol }], usdcIn: Number(amount) / 1e6 }),
      });
      const qd = await qr.json();
      const q = (qd.quotes ?? [])[0];
      if (!q?.minOut) throw new Error(`No reference quote for ${token.symbol}.`);
      setRunStatus(`Executing a real ${token.symbol} swap on Base Sepolia…`);
      const h2 = await wallet.writeContract({
        address: testnet.account as `0x${string}`,
        abi: A.MandateAccount.abi,
        functionName: "executeStockBuy",
        args: [
          getAddress(token.address.toLowerCase() as `0x${string}`),
          amount,
          parseUnits(String(q.minOut), 8),
          BigInt(Math.floor(Date.now() / 1000) + 600),
        ],
        account: account as `0x${string}`,
      });
      setRunTx(h2);
      await pub.waitForTransactionReceipt({ hash: h2 });
      setRunStatus(`Bought ${token.symbol} on Base Sepolia through the testnet AMM.`);
    } catch (e: any) {
      setRunStatus("Error: " + (e?.shortMessage || e?.message || String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="sub">
        Deploy the full testnet stack on Base Sepolia: mock tUSDC, mock stock tokens, a real
        constant-product AMM with seeded liquidity, and the MandateAccount. You receive 10,000
        tUSDC to trade with. No real funds.
      </p>

      <div className="btn-row">
        <button className="btn primary" onClick={deployTestnet} disabled={busy || allowlist.length === 0}>
          {busy ? "Deploying…" : testnet ? "Redeploy testnet stack" : "Deploy testnet stack"}
        </button>
        <button className="btn" onClick={fundAndBuy} disabled={busy || !testnet || allowlist.length === 0}>
          Fund &amp; buy on Sepolia
        </button>
        <a className="btn" href={SEPOLIA.explorer} target="_blank" rel="noreferrer">
          Sepolia Basescan
        </a>
      </div>

      {status && (
        <div className="mcard">
          <div className="kv"><span>Status</span><span className="v">{status}</span></div>
        </div>
      )}

      {testnet && (
        <div className="mcard">
          <div className="kv"><span>Testnet USDC</span><span className="v">{testnet.usdc.slice(0, 10)}…</span></div>
          <div className="kv"><span>Testnet AMM</span><span className="v">{testnet.router.slice(0, 10)}…</span></div>
          <div className="kv">
            <span>Mandate account</span>
            <span className="v">
              <a href={`${SEPOLIA.explorer}/address/${testnet.account}`} target="_blank" rel="noreferrer">
                {testnet.account.slice(0, 10)}…
              </a>
            </span>
          </div>
          <div className="digest">tokens: {testnet.tokens.map((t) => t.symbol).join(" · ")}</div>
        </div>
      )}

      {runStatus && (
        <div className="mcard">
          <div className="kv"><span>Onchain run</span><span className="v">{runStatus}</span></div>
          {runTx && (
            <div className="digest">
              tx:{" "}
              <a href={`${SEPOLIA.explorer}/tx/${runTx}`} target="_blank" rel="noreferrer">
                {runTx}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
