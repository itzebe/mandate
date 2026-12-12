"use client";
import { useEffect, useState } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  formatEther,
  getAddress,
  http,
  parseUnits,
} from "viem";
import { baseSepolia } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import artifacts from "../lib/generated/artifacts.json";
import type { MandateInput, Token } from "../lib/types";
import { deployTestnetStack, FAUCET, loadTestnet, saveTestnet, SEPOLIA, type TestnetStack } from "../lib/testnet";

const A = artifacts as Record<string, { abi: any[]; bytecode: string }>;
const BURNER_KEY = "mandate.burner.v1";

const usdcAbi = [
  { name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "transfer", type: "function", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

type Mode = "injected" | "burner";
type WalletInfo = { mode: Mode; address: string; chainId: number; balance: string };

function friendly(e: any): string {
  if (e?.code === 4001) return "You rejected the request in your wallet.";
  const msg = e?.shortMessage || e?.message || String(e);
  if (/insufficient funds|gas required exceeds|exceeds the balance/i.test(msg)) {
    return "Not enough Base Sepolia ETH for gas. Copy your address and use Get testnet ETH.";
  }
  return msg;
}

async function switchChain(eth: any) {
  const want = SEPOLIA.chainIdHex;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: want }] });
  } catch (e: any) {
    if (e?.code === 4902) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: want,
          chainName: "Base Sepolia",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [SEPOLIA.rpc],
          blockExplorerUrls: [SEPOLIA.explorer],
        }],
      });
    } else throw e;
  }
}

export default function DeployPanel({ mandate, allowlist }: { mandate: MandateInput; allowlist: Token[] }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [runStatus, setRunStatus] = useState("");
  const [runTx, setRunTx] = useState("");
  const [testnet, setTestnet] = useState<TestnetStack | null>(null);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [walletErr, setWalletErr] = useState("");
  const [burnerKey, setBurnerKey] = useState<`0x${string}` | null>(null);

  useEffect(() => {
    setTestnet(loadTestnet());
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(BURNER_KEY) : null;
    if (saved) {
      try {
        const account = privateKeyToAccount(saved as `0x${string}`);
        setBurnerKey(saved as `0x${string}`);
        setWallet({ mode: "burner", address: account.address, chainId: SEPOLIA.chainId, balance: "" });
        void refreshBalance(account.address);
      } catch {}
    }
  }, []);

  function pubClient() {
    return createPublicClient({ chain: baseSepolia, transport: http(SEPOLIA.rpc) });
  }

  async function refreshBalance(address: string) {
    try {
      const pub = pubClient();
      const [bal, chainId] = await Promise.all([
        pub.getBalance({ address: address as `0x${string}` }),
        pub.getChainId(),
      ]);
      setWallet((w) => (w ? { ...w, balance: formatEther(bal), chainId: Number(chainId) } : w));
    } catch {}
  }

  async function connectInjected() {
    setWalletErr("");
    try {
      const eth = (window as any).ethereum;
      if (!eth) throw new Error("No browser wallet found. Use a burner test wallet below.");
      const accounts: string[] = await eth.request({ method: "eth_requestAccounts" });
      if (!accounts?.[0]) throw new Error("No account returned.");
      const chainId: string = await eth.request({ method: "eth_chainId" });
      if (chainId !== SEPOLIA.chainIdHex) await switchChain(eth);
      const address = getAddress(accounts[0]);
      setWallet({ mode: "injected", address, chainId: SEPOLIA.chainId, balance: "" });
      await refreshBalance(address);
    } catch (e: any) {
      setWalletErr(friendly(e));
    }
  }

  function createBurner() {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    window.localStorage.setItem(BURNER_KEY, pk);
    setBurnerKey(pk);
    setWallet({ mode: "burner", address: account.address, chainId: SEPOLIA.chainId, balance: "" });
    setWalletErr("");
    void refreshBalance(account.address);
  }

  function clearBurner() {
    window.localStorage.removeItem(BURNER_KEY);
    setBurnerKey(null);
    setWallet(null);
    setWalletErr("");
  }

  async function session() {
    if (wallet?.mode === "burner" && burnerKey) {
      const account = privateKeyToAccount(burnerKey);
      const walletClient = createWalletClient({ account, chain: baseSepolia, transport: http(SEPOLIA.rpc) });
      return { account: account.address, wallet: walletClient, pub: pubClient() };
    }
    if (wallet?.mode === "injected") {
      const eth = (window as any).ethereum;
      if (!eth) throw new Error("No browser wallet found. Use a burner test wallet below.");
      const chainId: string = await eth.request({ method: "eth_chainId" });
      if (chainId !== SEPOLIA.chainIdHex) await switchChain(eth);
      const walletClient = createWalletClient({ chain: baseSepolia, transport: custom(eth) });
      return { account: wallet.address as `0x${string}`, wallet: walletClient, pub: pubClient() };
    }
    throw new Error("Connect a wallet or create a burner first.");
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
      const { account, wallet: walletClient, pub } = await session();
      const gas = await pub.getBalance({ address: account as `0x${string}` });
      if (gas === 0n) throw new Error("Not enough Base Sepolia ETH for gas. Copy your address and use Get testnet ETH.");
      setStatus("Deploying tUSDC, stock tokens, AMM, and liquidity…");
      const prices = await referencePrices();
      const stack = await deployTestnetStack({
        wallet: walletClient as any,
        pub: pub as any,
        account: account as `0x${string}`,
        mandate,
        allowlist,
        prices,
      });
      saveTestnet(stack);
      setTestnet(stack);
      setStatus("Stack deployed. 10,000 tUSDC minted to your wallet. Next: Fund & buy.");
      void refreshBalance(account);
    } catch (e: any) {
      setStatus(friendly(e));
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
      const { account, wallet: walletClient, pub } = await session();
      const gas = await pub.getBalance({ address: account as `0x${string}` });
      if (gas === 0n) throw new Error("Not enough Base Sepolia ETH for gas. Copy your address and use Get testnet ETH.");
      const perTx = parseUnits(String(mandate.perTxCapUsdc), 6);
      const txAccount = walletClient.account ?? (account as `0x${string}`);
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
        const h = await walletClient.writeContract({
          address: testnet.usdc as `0x${string}`,
          abi: usdcAbi,
          functionName: "transfer",
          args: [testnet.account as `0x${string}`, amount],
          account: txAccount,
        });
        await pub.waitForTransactionReceipt({ hash: h });
      }
      const token = testnet.tokens.find((t) => t.symbol === "TSLAc");
      if (!token) throw new Error("Add TSLAc to the allowlist to use the testnet buy.");
      const quoteToken = allowlist.find((t) => t.symbol === token.symbol) ?? token;
      const qr = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokens: [{ address: quoteToken.address, symbol: quoteToken.symbol }], usdcIn: Number(amount) / 1e6 }),
      });
      const qd = await qr.json();
      const q = (qd.quotes ?? [])[0];
      if (!q?.minOut) throw new Error(`No reference quote for ${token.symbol}.`);
      setRunStatus(`Executing a real ${token.symbol} swap on Base Sepolia…`);
      const h2 = await walletClient.writeContract({
        address: testnet.account as `0x${string}`,
        abi: A.MandateAccount.abi,
        functionName: "executeStockBuy",
        args: [
          getAddress(token.address.toLowerCase() as `0x${string}`),
          amount,
          parseUnits(String(q.minOut), 8),
          BigInt(Math.floor(Date.now() / 1000) + 600),
        ],
        account: txAccount,
      });
      setRunTx(h2);
      await pub.waitForTransactionReceipt({ hash: h2 });
      setRunStatus(`Bought ${token.symbol} on Base Sepolia through the testnet AMM.`);
      void refreshBalance(account);
    } catch (e: any) {
      setRunStatus(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  function copy(text: string) {
    if (navigator.clipboard) void navigator.clipboard.writeText(text).catch(() => {});
  }

  return (
    <div>
      <div className="wallet-panel">
        <div className="wallet-head">
          <div>
            <span className="wallet-kicker">Test with a wallet</span>
            <h5>Deploy your own stack on Base Sepolia</h5>
          </div>
          <span className="wallet-network">Chain 84532</span>
        </div>
        <ol className="wallet-steps">
          <li><b>01</b><span>Connect a browser wallet, or create a burner test wallet.</span></li>
          <li><b>02</b><span>Copy the address and get testnet ETH for gas.</span></li>
          <li><b>03</b><span>Deploy the stack, fund the account, and buy $5 of TSLAc.</span></li>
        </ol>
        <div className="wallet-actions">
          <button className="btn primary" type="button" onClick={connectInjected} disabled={busy}>Connect wallet</button>
          <button className="btn" type="button" onClick={createBurner} disabled={busy}>
            {wallet?.mode === "burner" ? "New burner wallet" : "Use a burner test wallet"}
          </button>
          <a className="btn" href={FAUCET} target="_blank" rel="noreferrer">Get testnet ETH</a>
        </div>
        {wallet && (
          <div className="wallet-grid">
            <div>
              <span>Address</span>
              <strong>{short(wallet.address)}</strong>
              <button className="link" type="button" onClick={() => copy(wallet.address)}>copy</button>
            </div>
            <div><span>Mode</span><strong>{wallet.mode === "burner" ? "Burner" : "Browser"}</strong></div>
            <div><span>Network</span><strong>{wallet.chainId === SEPOLIA.chainId ? "Base Sepolia" : `Chain ${wallet.chainId}`}</strong></div>
            <div>
              <span>Gas balance</span>
              <strong>{wallet.balance ? `${Number(wallet.balance).toFixed(5)} ETH` : "—"}</strong>
              <button className="link" type="button" onClick={() => refreshBalance(wallet.address)}>refresh</button>
            </div>
          </div>
        )}
        {wallet?.mode === "burner" && (
          <p className="wallet-note">
            Burner key is stored in this browser. Testnet only; never send mainnet funds.{" "}
            <button className="link" type="button" onClick={clearBurner}>clear</button>
          </p>
        )}
        {walletErr && <div className="err">{walletErr}</div>}
      </div>

      <div className="btn-row">
        <button className="btn primary" type="button" onClick={deployTestnet} disabled={busy || allowlist.length === 0}>
          {busy ? "Deploying…" : testnet ? "Redeploy testnet stack" : "Deploy testnet stack"}
        </button>
        <button className="btn" type="button" onClick={fundAndBuy} disabled={busy || !testnet || allowlist.length === 0}>
          Fund &amp; buy on Sepolia
        </button>
        <a className="btn" href={SEPOLIA.explorer} target="_blank" rel="noreferrer">Sepolia Basescan</a>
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
          {testnet.factoryTx && (
            <div className="digest">
              deploy:{" "}
              <a href={`${SEPOLIA.explorer}/tx/${testnet.factoryTx}`} target="_blank" rel="noreferrer">
                factory tx
              </a>
              {testnet.accountTx ? (
                <>
                  {" · "}
                  <a href={`${SEPOLIA.explorer}/tx/${testnet.accountTx}`} target="_blank" rel="noreferrer">
                    account tx
                  </a>
                </>
              ) : null}
            </div>
          )}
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
