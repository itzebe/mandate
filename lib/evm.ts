import { VM } from "@ethereumjs/vm";
import { Common, Chain, Hardfork } from "@ethereumjs/common";
import { LegacyTransaction } from "@ethereumjs/tx";
import { Account, Address, hexToBytes, privateToAddress, bytesToHex } from "@ethereumjs/util";
import { Interface, getAddress, keccak256, toUtf8Bytes } from "ethers";
import artifacts from "./generated/artifacts.json";
import type { Action, ActionResult, MandateInput, SimResult, Token } from "./types";

const A = artifacts as Record<string, { abi: any[]; bytecode: string }>;
const common = new Common({ chain: Chain.Mainnet, hardfork: Hardfork.Shanghai });
const GP = 1_000_000_000n;

const key = (b: string) => hexToBytes("0x" + b.repeat(32));
const OWNER = key("11");
const AGENT = key("22");
const addrOf = (k: Uint8Array) => new Address(privateToAddress(k));
const ownerAddr = getAddress(bytesToHex(privateToAddress(OWNER)));
const agentAddr = getAddress(bytesToHex(privateToAddress(AGENT)));

const usdc6 = (n: number) => BigInt(Math.max(0, Math.round(n * 1_000_000)));

function decodeError(iface: Interface, res: any): string {
  const rv = res.execResult?.returnValue;
  if (!rv || rv.length === 0) return "reverted";
  const hex = bytesToHex(rv);
  try {
    const e = iface.parseError(hex);
    if (e) {
      const args = e.args?.length ? `(${e.args.map((a: any) => a.toString()).join(", ")})` : "";
      return e.name + args;
    }
  } catch {}
  try {
    return "Error: " + iface.decodeErrorResult("Error(string)", hex)[0];
  } catch {}
  return "revert " + hex.slice(0, 10);
}

export async function runSimulation(input: {
  mandate: MandateInput;
  allowlist: Token[];
  actions: Action[];
  fundUsdc?: number;
  prices?: Record<string, number>;
}): Promise<SimResult> {
  const notes: string[] = [];
  const vm = await VM.create({ common });
  const now = Math.floor(Date.now() / 1000);

  for (const k of [OWNER, AGENT]) {
    await vm.stateManager.putAccount(addrOf(k), new Account(0n, 10n ** 21n));
  }

  async function send(from: Uint8Array, to: string | undefined, data: Uint8Array, ts: number) {
    const st = await vm.stateManager.getAccount(addrOf(from));
    const nonce = st?.nonce ?? 0n;
    const tx = LegacyTransaction.fromTxData(
      { nonce, gasPrice: GP, gasLimit: 8_000_000n, to: to ? new Address(hexToBytes(to)) : undefined, data, value: 0n },
      { common }
    );
    const block = (await import("@ethereumjs/block")).Block.fromBlockData(
      { header: { timestamp: BigInt(ts) } },
      { common }
    );
    return vm.runTx({ tx: tx.sign(from), skipBalance: true, block });
  }

  async function deploy(name: string, args: any[], ts: number): Promise<string> {
    const art = A[name];
    const iface = new Interface(art.abi);
    const data = hexToBytes(art.bytecode + iface.encodeDeploy(args).slice(2));
    const res = await send(OWNER, undefined, data, ts);
    if (res.execResult.exceptionError) throw new Error(`deploy ${name}: ${decodeError(iface, res)}`);
    return res.createdAddress!.toString();
  }

  async function view(to: string, iface: Interface, fn: string, args: any[] = []) {
    const res = await vm.evm.runCall({
      caller: addrOf(OWNER),
      to: new Address(hexToBytes(to)),
      data: hexToBytes(iface.encodeFunctionData(fn, args)),
      gasLimit: 6_000_000n,
    });
    if (res.execResult.exceptionError) throw new Error(`view ${fn} reverted`);
    return iface.decodeFunctionResult(fn, bytesToHex(res.execResult.returnValue));
  }

  async function tx(iface: Interface, to: string, fn: string, args: any[], from: Uint8Array, ts: number) {
    return send(from, to, hexToBytes(iface.encodeFunctionData(fn, args)), ts);
  }

  // ---- collect tokens, deploy mocks ----
  const byLower = new Map<string, Token>();
  for (const t of input.allowlist) byLower.set(t.address.toLowerCase(), t);
  for (const a of input.actions) if (a.token) {
    const k = a.token.toLowerCase();
    if (!byLower.has(k)) byLower.set(k, { address: a.token, symbol: a.symbol ?? a.token.slice(0, 6), name: a.token, decimals: 8 });
  }

  const usdc = await deploy("MockERC20", ["USD Coin", "USDC", 6], now);
  const router = await deploy("MockRouter", [], now);
  const R = new Interface(A.MockRouter.abi);
  const E = new Interface(A.MockERC20.abi);

  const mockOf = new Map<string, string>(); // lower real addr -> mock addr
  for (const [k, t] of byLower) {
    const mock = await deploy("MockERC20", [t.name || t.symbol, t.symbol, 8], now);
    mockOf.set(k, mock);
    const price = input.prices?.[t.symbol] ?? 1;
    const rate = BigInt(Math.max(1, Math.round(1e8 / price)));
    await tx(R, router, "setRate", [getAddress(mock), rate], OWNER, now);
  }

  // ---- mandate ----
  const expiry = input.mandate.expiryDays > 0 ? now + input.mandate.expiryDays * 86400 : 0;
  const m = input.mandate;
  const perTx = usdc6(m.perTxCapUsdc);
  const daily = usdc6(m.dailyCapUsdc);
  const portfolio = usdc6(m.portfolioCapUsdc);
  const bps = Math.max(0, Math.min(10000, Math.round(m.maxWeightBps)));
  if (perTx === 0n || daily === 0n || perTx > daily) throw new Error("invalid mandate caps");
  if (bps !== 0 && portfolio === 0n) throw new Error("weight cap needs a portfolio cap");

  const allowlistMocks = input.allowlist.map((t) => getAddress(mockOf.get(t.address.toLowerCase())!));
  if (allowlistMocks.length === 0) throw new Error("empty allowlist");

  const mandateTuple = [BigInt(expiry), perTx, daily, portfolio, bps, false];
  const spacings = input.allowlist.map(() => 10);
  const account = await deploy("MandateAccount", [usdc, router, agentAddr, mandateTuple, allowlistMocks, spacings], now);
  const M = new Interface(A.MandateAccount.abi);

  const fund = usdc6(input.fundUsdc ?? 1000);
  await tx(E, usdc, "mint", [getAddress(account), fund], OWNER, now);

  // ---- run actions ----
  const results: ActionResult[] = [];
  const symOf = (addr?: string) => {
    if (!addr) return null;
    return byLower.get(addr.toLowerCase())?.symbol ?? addr.slice(0, 8);
  };

  let i = 0;
  for (const a of input.actions) {
    const ref = keccak256(toUtf8Bytes(`${i}:${a.type}:${a.token ?? ""}:${a.usdc ?? ""}`)).slice(0, 12);
    if (a.type === "revoke") {
      const r = await tx(M, account, "revoke", [], OWNER, now);
      results.push({
        index: i, type: "revoke", symbol: null, usdc: null,
        status: r.execResult.exceptionError ? "blocked" : "info",
        reason: r.execResult.exceptionError ? decodeError(M, r) : "Mandate revoked by owner",
        txRef: ref, gasUsed: r.totalGasSpent?.toString() ?? "0", event: null,
      });
      i++;
      continue;
    }

    const mock = mockOf.get((a.token ?? "").toLowerCase());
    const amount = usdc6(a.usdc ?? 0);
    if (!mock) {
      results.push({
        index: i, type: "buy", symbol: symOf(a.token), usdc: a.usdc ?? 0,
        status: "blocked", reason: "UNKNOWN_TOKEN", txRef: ref, gasUsed: "0", event: null,
      });
      i++;
      continue;
    }
    const r = await tx(M, account, "executeStockBuy", [getAddress(mock), amount, 0n, BigInt(now + 3600)], AGENT, now);
    let event = null;
    const topic = M.getEvent("TradeExecuted")!.topicHash;
    const log = (r.execResult.logs || []).find((l: any) => bytesToHex(l[1][0]) === topic);
    if (log) {
      const parsed = M.parseLog({ topics: log[1].map((t: Uint8Array) => bytesToHex(t)), data: bytesToHex(log[2]) });
      event = {
        token: symOf(a.token) ?? "",
        usdcIn: parsed!.args.usdcIn.toString(),
        tokenOut: parsed!.args.tokenOut.toString(),
        dailySpentAfter: parsed!.args.dailySpentAfter.toString(),
      };
    }
    results.push({
      index: i, type: "buy", symbol: symOf(a.token), usdc: a.usdc ?? 0,
      status: r.execResult.exceptionError ? "blocked" : "allowed",
      reason: r.execResult.exceptionError ? decodeError(M, r) : "OK",
      txRef: ref, gasUsed: r.totalGasSpent?.toString() ?? "0", event,
    });
    i++;
  }

  // ---- final state ----
  const dailySpent = (await view(account, M, "dailySpent"))[0] as bigint;
  const revoked = (await view(account, M, "mandate"))[5] as boolean;
  const usdcBal = (await view(usdc, E, "balanceOf", [getAddress(account)]))[0] as bigint;
  const digest = (await view(account, M, "mandateDigest"))[0] as string;

  const positions = [];
  for (const t of input.allowlist) {
    const mock = mockOf.get(t.address.toLowerCase())!;
    const notional = (await view(account, M, "positionNotional", [getAddress(mock)]))[0] as bigint;
    const bal = (await view(mock, E, "balanceOf", [getAddress(account)]))[0] as bigint;
    positions.push({ address: t.address, symbol: t.symbol, notionalUsdc: Number(notional) / 1e6, balance: bal.toString() });
  }

  notes.push("Local EVM: real MandateAccount bytecode, deterministic, no gas.");
  notes.push("Token sizing uses live Base Slipstream mid-prices; the swap venue is a deterministic mock.");
  notes.push("Weight is measured against the owner-declared portfolio cap, not a live NAV oracle.");
  notes.push("Testnet-only build: no mainnet trading path; the contract itself is venue- and jurisdiction-agnostic.");

  return {
    engine: "ethereumjs-vm / shanghai",
    account,
    digest,
    fundedUsdc: Number(fund) / 1e6,
    mandate: m,
    prices: input.prices ?? {},
    priceSource: "slipstream-base-mid",
    allowlist: input.allowlist.map((t) => ({ address: t.address, symbol: t.symbol })),
    actions: results,
    final: {
      dailySpentUsdc: Number(dailySpent) / 1e6,
      revoked,
      usdcBalance: Number(usdcBal) / 1e6,
      positions,
    },
    notes,
  };
}
