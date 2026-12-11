// Real-bytecode tests for MandateAccount, executed in @ethereumjs/vm (no chain, no gas).
import fs from "node:fs";
import { VM } from "@ethereumjs/vm";
import { Common, Chain, Hardfork } from "@ethereumjs/common";
import { LegacyTransaction } from "@ethereumjs/tx";
import { Block } from "@ethereumjs/block";
import { Account, Address, hexToBytes, privateToAddress, bytesToHex } from "@ethereumjs/util";
import { Interface, getAddress } from "ethers";

const A = JSON.parse(fs.readFileSync("lib/generated/artifacts.json", "utf8"));
const common = new Common({ chain: Chain.Mainnet, hardfork: Hardfork.Shanghai });
const GP = 1_000_000_000n;

const pk = (b) => hexToBytes("0x" + b.repeat(32));
const OWNER = pk("11"), AGENT = pk("22"), ATTACKER = pk("33");
const addrOf = (k) => new Address(privateToAddress(k));

let pass = 0, fail = 0;
function ok(name, cond, extra = "") {
  if (cond) { pass++; console.log("  ✓", name); }
  else { fail++; console.log("  ✗ FAIL", name, extra); }
}

function mkBlock(ts) {
  return Block.fromBlockData({ header: { timestamp: BigInt(ts) } }, { common });
}

async function main() {
  const vm = await VM.create({ common });
  const nonces = new Map();
  for (const k of [OWNER, AGENT, ATTACKER]) {
    await vm.stateManager.putAccount(addrOf(k), new Account(0n, 10n ** 21n));
    nonces.set(bytesToHex(privateToAddress(k)), 0n);
  }

  async function send({ from, to, data, ts }) {
    const acctState = await vm.stateManager.getAccount(addrOf(from));
    const n = acctState?.nonce ?? 0n;
    const tx = LegacyTransaction.fromTxData(
      { nonce: n, gasPrice: GP, gasLimit: 8_000_000n, to, data, value: 0n },
      { common }
    );
    const block = ts ? mkBlock(ts) : undefined;
    const res = await vm.runTx({ tx: tx.sign(from), skipBalance: true, block });
    return res;
  }

  async function view({ to, iface, fn, args = [], from }) {
    const data = hexToBytes(iface.encodeFunctionData(fn, args));
    const res = await vm.evm.runCall({
      caller: addrOf(from || OWNER),
      to: new Address(hexToBytes(to)),
      data,
      gasLimit: 5_000_000n,
    });
    if (res.execResult.exceptionError) throw new Error("view reverted: " + res.execResult.exceptionError.error);
    return iface.decodeFunctionResult(fn, bytesToHex(res.execResult.returnValue));
  }

  function decodeError(iface, res) {
    const rv = res.execResult?.returnValue;
    if (!rv || rv.length === 0) return "revert";
    const hex = bytesToHex(rv);
    try { const e = iface.parseError(hex); if (e) return e.name; } catch {}
    try { return "Error:" + iface.decodeErrorResult("Error(string)", hex)[0]; } catch {}
    return "revert:" + hex.slice(0, 10);
  }

  // ---- deploy ----
  const usdc = "0x1000000000000000000000000000000000000001";
  const nvda = "0xb2000000000000000000000000000000000000a1";
  const aapl = "0xb2000000000000000000000000000000000000a2";
  const tsla = "0xb2000000000000000000000000000000000000a3";

  async function deploy(name, args, ts) {
    const art = A[name];
    const iface = new Interface(art.abi);
    const data = hexToBytes(art.bytecode + iface.encodeDeploy(args).slice(2));
    const res = await send({ from: OWNER, data, ts });
    if (res.execResult.exceptionError) throw new Error(`deploy ${name}: ` + decodeError(iface, res));
    return res.createdAddress.toString();
  }

  const now = 1_800_000_000;
  const expiry = now + 7 * 86400;
  // caps in USDC 6dp
  const mandate = [expiry, 5_000_000n, 12_000_000n, 20_000_000n, 0, false]; // $5/tx, $12/day, weight off
  const mandateW = [expiry, 5_000_000n, 12_000_000n, 20_000_000n, 4000, false]; // + 40% weight

  const usdcA = await deploy("MockERC20", ["USD Coin", "USDC", 6], now);
  const nvdaA = await deploy("MockERC20", ["NVIDIA", "NVDAc", 8], now);
  const aaplA = await deploy("MockERC20", ["Apple", "AAPLc", 8], now);
  const tslaA = await deploy("MockERC20", ["Tesla", "TSLAc", 8], now);
  const routerA = await deploy("MockRouter", [], now);
  const acctA = await deploy(
    "MandateAccount",
    [usdcA, routerA, getAddress(bytesToHex(privateToAddress(AGENT))), mandate, [nvdaA, aaplA], [10, 10]],
    now
  );

  const R = new Interface(A.MockRouter.abi);
  const M = new Interface(A.MandateAccount.abi);
  const E = new Interface(A.MockERC20.abi);
  const asAddr = (a) => getAddress(typeof a === "string" ? a : bytesToHex(a.length === 32 ? privateToAddress(a) : a));

  async function tx(iface, to, fn, args, from, ts) {
    const res = await send({ from, to, data: hexToBytes(iface.encodeFunctionData(fn, args)), ts });
    return res;
  }

  // setup: rates (1 USDC -> 1 stock, 6dp -> 8dp => rate 100), fund account, mint to owner for withdraw test
  await tx(R, routerA, "setRate", [asAddr(nvdaA), 100_000_000n], OWNER, now);
  await tx(R, routerA, "setRate", [asAddr(aaplA), 100_000_000n], OWNER, now);
  await tx(R, routerA, "setRate", [asAddr(tslaA), 100_000_000n], OWNER, now);
  await tx(E, usdcA, "mint", [asAddr(acctA), 1000_000_000n], OWNER, now); // 1000 USDC
  await tx(E, usdcA, "mint", [asAddr(OWNER), 10_000_000n], OWNER, now);

  const usdcBal = async (who) => (await view({ to: usdcA, iface: E, fn: "balanceOf", args: [asAddr(who)] }))[0];
  const tokBal = async (t, who) => (await view({ to: t, iface: E, fn: "balanceOf", args: [asAddr(who)] }))[0];
  const allowance = async (owner, spender) => (await view({ to: usdcA, iface: E, fn: "allowance", args: [asAddr(owner), asAddr(spender)] }))[0];

  console.log("\n[1] allowed buy within caps");
  let r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 4_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("buy $4 NVDAc succeeds", !r.execResult.exceptionError, decodeError(M, r));
  ok("dailySpent == $4", (await view({ to: acctA, iface: M, fn: "dailySpent" }))[0] === 4_000_000n);
  ok("positionNotional NVDAc == $4", (await view({ to: acctA, iface: M, fn: "positionNotional", args: [asAddr(nvdaA)] }))[0] === 4_000_000n);
  ok("agent received 400e8 NVDAc", (await tokBal(nvdaA, acctA)) === 400_000_000n);
  ok("router approval reset to 0", (await allowance(acctA, routerA)) === 0n);
  const tradeTopic = M.getEvent("TradeExecuted").topicHash;
  const hasEvent = (r.execResult.logs || []).some((l) => bytesToHex(l[1][0]) === tradeTopic);
  ok("TradeExecuted emitted", hasEvent);

  console.log("\n[2] per-tx cap");
  r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 9_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("$9 buy reverts PerTxCapExceeded", decodeError(M, r) === "PerTxCapExceeded");

  console.log("\n[3] daily cap");
  // spent $4; $5 more -> $9 ok; then $4 more -> $13 > $12 reverts
  r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 5_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("second $5 buy ok (spent $9)", !r.execResult.exceptionError, decodeError(M, r));
  r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 4_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("third $4 buy reverts DailyCapExceeded", decodeError(M, r) === "DailyCapExceeded");

  console.log("\n[4] token not allowed");
  r = await tx(M, acctA, "executeStockBuy", [asAddr(tslaA), 1_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("TSLAc reverts TokenNotAllowed", decodeError(M, r) === "TokenNotAllowed");

  console.log("\n[5] zero amount");
  r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 0n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("zero reverts ZeroAmount", decodeError(M, r) === "ZeroAmount");

  console.log("\n[6] unauthorized caller");
  r = await tx(M, acctA, "executeStockBuy", [asAddr(nvdaA), 1_000_000n, 0n, BigInt(now + 3600)], ATTACKER, now);
  ok("non-agent reverts Unauthorized", decodeError(M, r) === "Unauthorized");
  r = await tx(M, acctA, "revoke", [], ATTACKER, now);
  ok("non-owner revoke reverts Unauthorized", decodeError(M, r) === "Unauthorized");

  console.log("\n[7] weight cap (fresh account, 40% of $20 = $8)");
  const acct2 = await deploy("MandateAccount", [usdcA, routerA, getAddress(bytesToHex(privateToAddress(AGENT))), mandateW, [nvdaA, aaplA], [10, 10]], now);
  await tx(E, usdcA, "mint", [asAddr(acct2), 1000_000_000n], OWNER, now);
  r = await tx(M, acct2, "executeStockBuy", [asAddr(nvdaA), 5_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("first $5 ok (<= $8 weight)", !r.execResult.exceptionError, decodeError(M, r));
  r = await tx(M, acct2, "executeStockBuy", [asAddr(nvdaA), 4_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("$9 total NVDAc reverts WeightCapExceeded", decodeError(M, r) === "WeightCapExceeded");

  console.log("\n[8] expiry");
  const shortExpiry = now + 100;
  const acct3 = await deploy("MandateAccount", [usdcA, routerA, getAddress(bytesToHex(privateToAddress(AGENT))), [shortExpiry, 5_000_000n, 12_000_000n, 20_000_000n, 4000, false], [nvdaA], [10]], now);
  await tx(E, usdcA, "mint", [asAddr(acct3), 1000_000_000n], OWNER, now);
  r = await tx(M, acct3, "executeStockBuy", [asAddr(nvdaA), 1_000_000n, 0n, BigInt(now + 10000)], AGENT, now + 200);
  ok("buy after expiry reverts MandateExpired", decodeError(M, r) === "MandateExpired");

  console.log("\n[9] revoke");
  await tx(M, acctA, "revoke", [], OWNER, now);
  r = await tx(M, acctA, "executeStockBuy", [asAddr(aaplA), 1_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("buy after revoke reverts MandateRevoked", decodeError(M, r) === "MandateRevoked");

  console.log("\n[10] checkBuy preflight");
  const cb = await view({ to: acctA, iface: M, fn: "checkBuy", args: [asAddr(aaplA), 1_000_000n] });
  ok("checkBuy on revoked returns REVOKED", cb[0] === false && cb[1] === "REVOKED");
  const cb2 = await view({ to: acct2, iface: M, fn: "checkBuy", args: [asAddr(tslaA), 1_000_000n] });
  ok("checkBuy non-allowlisted returns TOKEN_NOT_ALLOWED", cb2[0] === false && cb2[1] === "TOKEN_NOT_ALLOWED");
  const cb3 = await view({ to: acct2, iface: M, fn: "checkBuy", args: [asAddr(aaplA), 1_000_000n] });
  ok("checkBuy valid returns OK", cb3[0] === true && cb3[1] === "OK");

  console.log("\n[11] reentrancy cannot double-spend");
  const acct4 = await deploy("MandateAccount", [usdcA, routerA, getAddress(bytesToHex(privateToAddress(AGENT))), mandate, [nvdaA], [10]], now);
  await tx(E, usdcA, "mint", [asAddr(acct4), 1000_000_000n], OWNER, now);
  // router tries to re-enter executeStockBuy during the swap; sender is router (not agent) => rejected
  const reenterData = M.encodeFunctionData("executeStockBuy", [asAddr(nvdaA), 5_000_000n, 0n, BigInt(now + 3600)]);
  await tx(R, routerA, "setCallback", [asAddr(acct4), reenterData], OWNER, now);
  r = await tx(M, acct4, "executeStockBuy", [asAddr(nvdaA), 4_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  await tx(R, routerA, "setCallback", ["0x0000000000000000000000000000000000000000", "0x"], OWNER, now);
  ok("outer buy succeeds despite reentry attempt", !r.execResult.exceptionError, decodeError(M, r));
  ok("dailySpent only counts once ($4, not $9)", (await view({ to: acct4, iface: M, fn: "dailySpent" }))[0] === 4_000_000n);

  console.log("\n[12] withdraw owner-only");
  r = await tx(M, acctA, "withdraw", [asAddr(usdcA), 1_000_000n], AGENT, now);
  ok("agent cannot withdraw", decodeError(M, r) === "Unauthorized");
  const before = await usdcBal(OWNER);
  r = await tx(M, acctA, "withdraw", [asAddr(usdcA), 1_000_000n], OWNER, now);
  ok("owner withdraw succeeds", !r.execResult.exceptionError, decodeError(M, r));
  ok("owner USDC +$1", (await usdcBal(OWNER)) - before === 1_000_000n);

  console.log("\n[13] invalid mandate rejected");
  r = await tx(M, acct2, "setMandate", [[expiry, 9_000_000n, 5_000_000n, 20_000_000n, 0, false], [asAddr(nvdaA)], [10]], OWNER, now);
  ok("perTx > daily reverts InvalidMandate", decodeError(M, r) === "InvalidMandate");
  r = await tx(M, acct2, "setMandate", [[expiry, 5_000_000n, 12_000_000n, 20_000_000n, 4000, false], [], []], OWNER, now);
  ok("empty allowlist reverts InvalidMandate", decodeError(M, r) === "InvalidMandate");

  console.log("\n[14] aggregate portfolio cap");
  const acct5 = await deploy("MandateAccount", [usdcA, routerA, getAddress(bytesToHex(privateToAddress(AGENT))), [expiry, 5_000_000n, 50_000_000n, 20_000_000n, 0, false], [nvdaA], [10]], now);
  await tx(E, usdcA, "mint", [asAddr(acct5), 1000_000_000n], OWNER, now);
  for (let k = 0; k < 4; k++) r = await tx(M, acct5, "executeStockBuy", [asAddr(nvdaA), 5_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("4x $5 reaches $20 portfolio", !r.execResult.exceptionError, decodeError(M, r));
  r = await tx(M, acct5, "executeStockBuy", [asAddr(nvdaA), 1_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("$21 reverts PortfolioCapExceeded", decodeError(M, r) === "PortfolioCapExceeded");
  ok("totalNotional == $20", (await view({ to: acct5, iface: M, fn: "totalNotional" }))[0] === 20_000_000n);

  console.log("\n[15] withdraw frees notional");
  const bal5 = await tokBal(nvdaA, acct5);
  r = await tx(M, acct5, "withdraw", [asAddr(nvdaA), bal5], OWNER, now);
  ok("withdraw all stock", !r.execResult.exceptionError, decodeError(M, r));
  ok("totalNotional reset to 0", (await view({ to: acct5, iface: M, fn: "totalNotional" }))[0] === 0n);
  r = await tx(M, acct5, "executeStockBuy", [asAddr(nvdaA), 5_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("buy allowed again after withdraw", !r.execResult.exceptionError, decodeError(M, r));

  console.log("\n[16] spacing length mismatch");
  r = await tx(M, acct2, "setMandate", [[expiry, 5_000_000n, 12_000_000n, 20_000_000n, 0, false], [asAddr(nvdaA)], []], OWNER, now);
  ok("mismatched spacings revert InvalidMandate", decodeError(M, r) === "InvalidMandate");

  console.log("\n[16b] allowlist length cap");
  const many = Array.from({ length: 33 }, (_, i) => getAddress("0x" + (i + 1).toString(16).padStart(40, "0")));
  r = await tx(M, acct2, "setMandate", [[expiry, 5_000_000n, 12_000_000n, 20_000_000n, 0, false], many, many.map(() => 10)], OWNER, now);
  ok("33 tokens reverts InvalidMandate", decodeError(M, r) === "InvalidMandate");

  console.log("\n[17] constructor rejects non-contract usdc");
  try {
    await deploy("MandateAccount", [getAddress("0x000000000000000000000000000000000000dEaD"), routerA, getAddress(bytesToHex(privateToAddress(AGENT))), mandate, [nvdaA], [10]], now);
    ok("non-contract usdc rejected", false, "no revert");
  } catch (e) {
    ok("non-contract usdc rejected", /NotContract/.test(String(e.message)));
  }

  console.log("\n[18] testnet factory + constant-product AMM");
  const F = new Interface(A.TestnetFactory.abi);
  const fac = await deploy("TestnetFactory", [getAddress(bytesToHex(privateToAddress(AGENT))), ["TSLAc"], [346n * 10n ** 8n]], now);
  const tUsdc = (await view({ to: fac, iface: F, fn: "usdc" }))[0];
  const tRouter = (await view({ to: fac, iface: F, fn: "router" }))[0];
  const tToken = (await view({ to: fac, iface: F, fn: "tokens", args: [0n] }))[0];
  const acct6 = await deploy("MandateAccount", [tUsdc, tRouter, getAddress(bytesToHex(privateToAddress(AGENT))), mandate, [tToken], [10]], now);
  await tx(E, tUsdc, "transfer", [asAddr(acct6), 10_000_000n], AGENT, now);
  r = await tx(M, acct6, "executeStockBuy", [tToken, 5_000_000n, 0n, BigInt(now + 3600)], AGENT, now);
  ok("testnet AMM buy succeeds", !r.execResult.exceptionError, decodeError(M, r));
  const tOut = await tokBal(tToken, acct6);
  ok("testnet AMM returned stock", tOut > 0n, String(tOut));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
