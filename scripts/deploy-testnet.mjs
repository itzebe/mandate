import fs from "node:fs";
import {
  JsonRpcProvider,
  Wallet,
  ContractFactory,
  Contract,
  parseUnits,
  formatUnits,
} from "ethers";

const RPC = "https://sepolia.base.org";
const EXPLORER = "https://sepolia.basescan.org";
const FAUCET = "https://faucet.zalalena.com/base";

const META = [
  { symbol: "TSLAc", address: "0xb2000000000000000000001e800a7f5189430cD0" },
  { symbol: "GOOGLc", address: "0xb2000000000000000000002D0BA3164cc74f58B7" },
  { symbol: "AMDc", address: "0xB2000000000000000000000d8Ce462E99ee7A47B" },
  { symbol: "NFLXc", address: "0xb20000000000000000000058B8c947e44011dFE6" },
];

function readPk() {
  const env = fs.readFileSync(".env.local", "utf8");
  const m = env.match(/^TESTNET_DEPLOYER_PK=(.+)$/m);
  if (!m) throw new Error("TESTNET_DEPLOYER_PK is missing from .env.local");
  return m[1].trim();
}

async function referencePrices() {
  try {
    const r = await fetch("https://mandate-smoky.vercel.app/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tokens: META.map((t) => ({ address: t.address, symbol: t.symbol })),
        usdcIn: 5,
      }),
    });
    const d = await r.json();
    const out = {};
    for (const q of d.quotes ?? []) if (q.priceUsd) out[q.symbol] = q.priceUsd;
    if (META.every((t) => out[t.symbol])) return out;
  } catch {}
  return { TSLAc: 346, GOOGLc: 268, AMDc: 422, NFLXc: 62 };
}

const A = JSON.parse(fs.readFileSync("lib/generated/artifacts.json", "utf8"));
const provider = new JsonRpcProvider(RPC);
const wallet = new Wallet(readPk(), provider);
const balance = await provider.getBalance(wallet.address);

console.log("network : Base Sepolia (84532)");
console.log("deployer:", wallet.address);
console.log("balance :", formatUnits(balance, 18), "ETH");

if (balance === 0n) {
  console.log("\nFund this address with Base Sepolia ETH:");
  console.log(" ", FAUCET);
  console.log("  Claim 0.005 ETH (no login, no mainnet balance, hCaptcha).");
  process.exit(0);
}

const prices = await referencePrices();
const symbols = META.map((t) => t.symbol);
const pricesUsd8 = META.map((t) => BigInt(Math.max(1, Math.round(prices[t.symbol] * 1e8))));
console.log("prices  :", symbols.map((s) => `${s}=$${prices[s].toFixed(2)}`).join("  "));

console.log("\n1/4 deploying TestnetFactory (tUSDC, stocks, AMM, liquidity)…");
const Factory = new ContractFactory(A.TestnetFactory.abi, A.TestnetFactory.bytecode, wallet);
const factory = await Factory.deploy(wallet.address, symbols, pricesUsd8);
await factory.waitForDeployment();
const factoryAddr = await factory.getAddress();
const usdc = await factory.usdc();
const router = await factory.router();
const tokens = [];
for (let i = 0; i < symbols.length; i++) tokens.push(await factory.tokens(i));
console.log("  factory:", `${EXPLORER}/address/${factoryAddr}`);
console.log("  tUSDC  :", usdc);
console.log("  AMM    :", router);

const now = Math.floor(Date.now() / 1000);
const mandate = [
  BigInt(now + 7 * 86400),
  parseUnits("5", 6),
  parseUnits("12", 6),
  parseUnits("20", 6),
  4000,
  false,
];

console.log("\n2/4 deploying MandateAccount…");
const Account = new ContractFactory(A.MandateAccount.abi, A.MandateAccount.bytecode, wallet);
const account = await Account.deploy(usdc, router, wallet.address, mandate, tokens, tokens.map(() => 10));
await account.waitForDeployment();
const accountAddr = await account.getAddress();
console.log("  account:", `${EXPLORER}/address/${accountAddr}`);

console.log("\n3/4 funding the account with 100 tUSDC…");
const tUsdc = new Contract(usdc, A.MockERC20.abi, wallet);
const fundTx = await tUsdc.transfer(accountAddr, parseUnits("100", 6));
await fundTx.wait();
console.log("  tx:", `${EXPLORER}/tx/${fundTx.hash}`);

console.log("\n4/4 executing a $5 TSLAc buy through the testnet AMM…");
const routerC = new Contract(router, A.TestnetRouter.abi, wallet);
const amount = parseUnits("5", 6);
const quoted = await routerC.quote(tokens[0], amount);
const minOut = (quoted * 97n) / 100n;
const buyTx = await account.executeStockBuy(tokens[0], amount, minOut, now + 600);
const rc = await buyTx.wait();
console.log("  tx:", `${EXPLORER}/tx/${buyTx.hash}`);
console.log("  gas:", rc.gasUsed.toString());

const stock = new Contract(tokens[0], A.MockERC20.abi, wallet);
const stockBal = await stock.balanceOf(accountAddr);
const usdcBal = await tUsdc.balanceOf(accountAddr);
console.log("\naccount tUSDC :", formatUnits(usdcBal, 6));
console.log("account TSLAc :", formatUnits(stockBal, 8));
console.log("\ndone.");
