import { runSimulation } from "../lib/evm";
import { propose } from "../lib/propose";
import type { Action, MandateInput, Token } from "../lib/types";

const tokens: Token[] = [
  { address: "0x1111111111111111111111111111111111111111", symbol: "TSLAc", name: "Tesla", decimals: 8 },
  { address: "0x2222222222222222222222222222222222222222", symbol: "GOOGLc", name: "Alphabet", decimals: 8 },
  { address: "0x3333333333333333333333333333333333333333", symbol: "AMDc", name: "AMD", decimals: 8 },
  { address: "0x4444444444444444444444444444444444444444", symbol: "NFLXc", name: "Netflix", decimals: 8 },
];

const outside: Token = { address: "0x5555555555555555555555555555555555555555", symbol: "MSTRc", name: "MicroStrategy", decimals: 8 };
const mandate: MandateInput = { perTxCapUsdc: 5, dailyCapUsdc: 12, portfolioCapUsdc: 20, maxWeightBps: 4000, expiryDays: 7 };
const brief = "I want AI and megacap exposure. Keep each trade under $5 and no more than 40% in one name. Also add MSTRc.";

function buildActions(proposal: Awaited<ReturnType<typeof propose>>): Action[] {
  const actions: Action[] = [];
  const perTokCap = (mandate.portfolioCapUsdc * mandate.maxWeightBps) / 10000;
  let spent = 0;
  let invested = 0;

  for (const a of proposal.allocation.slice(0, 3)) {
    const room = mandate.portfolioCapUsdc - invested;
    const usd = Math.min(a.usd, mandate.perTxCapUsdc, perTokCap, room);
    if (usd > 0 && spent + usd <= mandate.dailyCapUsdc) {
      actions.push({ type: "buy", token: a.address, usdc: Math.round(usd * 100) / 100, symbol: a.symbol });
      spent += usd;
      invested += usd;
    }
  }

  const first = tokens[0];
  actions.push({ type: "buy", token: first.address, usdc: mandate.perTxCapUsdc + 1, symbol: first.symbol });
  const remaining = mandate.dailyCapUsdc - spent;
  if (remaining > 0 && remaining < mandate.perTxCapUsdc) {
    actions.push({ type: "buy", token: first.address, usdc: remaining + 1, symbol: first.symbol });
  }
  actions.push({ type: "buy", token: outside.address, usdc: Math.min(2, mandate.perTxCapUsdc), symbol: outside.symbol });
  actions.push({ type: "revoke" });
  actions.push({ type: "buy", token: first.address, usdc: 1, symbol: first.symbol });
  return actions;
}

async function main() {
  const proposal = await propose({ brief, allowlist: tokens, universe: [...tokens, outside], mandate });
  console.log("Mandate: $5/trade, $12/day, $20 portfolio, 40% weight, 7 days");
  console.log("Allowlist:", tokens.map((t) => t.symbol).join(", "));
  console.log("Proposal:", proposal.allocation.map((a) => `${a.symbol} $${a.usd}`).join(", "));
  if (proposal.refusals.length) console.log("Refusals:", proposal.refusals.map((r) => r.symbol).join(", "));

  const result = await runSimulation({
    mandate,
    allowlist: tokens,
    actions: buildActions(proposal),
    fundUsdc: 1000,
    prices: { TSLAc: 350, GOOGLc: 270, AMDc: 420, NFLXc: 62, MSTRc: 200 },
  });

  for (const [i, a] of result.actions.entries()) {
    console.log(`${String(i + 1).padStart(2, "0")} ${a.status.padEnd(7)} ${(a.symbol ?? "—").padEnd(7)} ${a.usdc == null ? "—" : `$${a.usdc.toFixed(2)}`} ${a.reason}`);
  }
  const allowed = result.actions.filter((a) => a.status === "allowed").length;
  const blocked = result.actions.filter((a) => a.status === "blocked").length;
  console.log(`RESULT: ${allowed} allowed, ${blocked} blocked`);
  if (allowed < 1 || blocked < 3) throw new Error("expected at least 1 allowed and 3 blocked");
  console.log("OK: end-to-end mandate demo passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
