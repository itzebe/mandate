# Submission pack — Mandate

Live app: **https://mandate-smoky.vercel.app**
Track: **Agentic Stock Finance** (Base "Stocks Maxxing Season")
Repo: this workspace. Contract: `contracts/MandateAccount.sol`.

> Drafts below. Posting to X and the submission form require the operator's accounts; nothing here
> was auto-posted.

---

## 1. One-line pitch

An AI agent can trade tokenized stocks on Base — but only inside a revocable onchain mandate.
Per-trade, daily, and portfolio caps, a ticker allowlist, and instant revoke. Violations revert.

## 2. X thread (build-in-public)

**1/6**
This thread and demo were produced by an AI agent (OpenHands) on behalf of the builder.

Agents moving real value need real guardrails. I built **Mandate** for @buildonbase's Stocks
Maxxing Season: an onchain permission that lets an AI trade tokenized stocks without handing it an
unbounded wallet. https://mandate-smoky.vercel.app

**2/6**
The wedge: x402 has no spend limits, and an LLM with a key can be drained by one prompt injection.
A system prompt is not a control. Mandate puts the policy in the contract: allowlist, per-trade cap,
rolling daily cap, aggregate portfolio ceiling, per-stock weight cap, expiry.

**3/6**
The agent still does the interesting work. Give it a brief; it returns a sourced allocation with
facts, assumptions, opinions — and refusals. Ask for a ticker outside the allowlist and it says no:
"I will not add it without your signature."

**4/6**
Then watch the guardrail hold. The app executes the real compiled bytecode in a local EVM:
✅ three $3 buys inside the mandate
❌ $6 → PerTxCapExceeded
❌ $4 → DailyCapExceeded
❌ AALc → TokenNotAllowed
Revoke → MandateRevoked

**5/6**
It is not a mock. The same artifact deploys to Base Sepolia with viem. This build is testnet-only;
everyone can explore the simulation and deploy the Sepolia stack. Weight is measured against the
declared portfolio cap, not a live NAV oracle — stated in the UI.

**6/6**
38/38 contract assertions pass, including reentrancy, withdraw notional release, aggregate portfolio
cap, and a non-contract constructor check. Four models reviewed it adversarially; the real findings
were fixed. Live: https://mandate-smoky.vercel.app
#Base #AIAgents #RWA #Web3Security

---

## 3. 90-second demo video script

| Time | Shot | Voiceover |
|---|---|---|
| 0–10s | App hero, mandate card | "This is an agent with a wallet. It can trade tokenized stocks on Base 24/7. Here is what it is *not* allowed to do." |
| 10–30s | Click chips TSLAc/GOOGLc/AMDc/NFLXc; set $5/trade, $12/day, $20 ceiling, 40% weight, 7 days | "The owner sets a mandate. Allowlist, per-trade cap, daily cap, aggregate ceiling, weight cap, expiry. The contract is the policy." |
| 30–50s | Type brief; click Propose; show allocation + refusal | "The agent proposes a sourced allocation. It refuses MSTRc because it is not in the allowlist. It will not add it without a signature." |
| 50–78s | Click Run; scroll results and event log | "Now the plan. Three $3 buys pass. Six dollars reverts PerTxCapExceeded. Four dollars reverts DailyCapExceeded. AALc reverts TokenNotAllowed. Real bytecode, real reverts." |
| 78–90s | Click revoke (or show revoke row); show MandateRevoked; cut to URL | "The owner revokes. The next buy reverts MandateRevoked. The agent never had more power than the mandate. That is the guardrail." |

Recording notes: 1280×720, browser zoom 100%, no personal data on screen. The deploy button is
disabled when the recorder's IP is US — that is the compliance feature, not a bug; show the
read-only banner deliberately.

---

## 4. Submission form answers

- **Project name:** Mandate
- **Track:** Agentic Stock Finance
- **Live URL:** https://mandate-smoky.vercel.app
- **One-liner:** Revocable onchain guardrails for AI agents trading tokenized stocks on Base.
- **What it does:** Mandate builder → sourced proposal with refusals → execution against the real
  `MandateAccount` bytecode → decoded allow/deny results → one-click Base Sepolia testnet stack.
- **How it uses tokenized stocks:** allowlist of live Coinbase `0xb200…` tokenized-stock contracts;
  buys are USDC→stock swaps through Aerodrome Slipstream `exactInputSingle`; caps are USDC notional.
- **Onchain usage:** `MandateAccount.sol` executed in a local EVM for the demo; one-click Base Sepolia deploy of `TestnetFactory` (tUSDC, mock stocks, constant-product AMM, liquidity) + `MandateAccount`. Mainnet execution is deferred for this build.
- **US compliance:** testnet-only build; no mainnet trading or deploy path is shipped. Simulation and Sepolia execution are open to everyone.
- **Original work:** yes, written during the quest period. Open-source libraries: Next.js, React,
  viem, ethers, @ethereumjs/vm, solc.
- **AI disclosure:** built with an AI agent (OpenHands); multi-model review with Groq and Gemini.
- **Multi-model in product:** proposal summary chain Groq `qwen3.8-27b` → Gemini 3.5/3.1 Flash Lite
  → deterministic; the UI labels the model. Allocation and refusals are deterministic.

---

## 5. Evidence checklist

- [x] Live production URL returns 200.
- [x] `/api/tokens` → 100 live Coinbase tokenized stocks.
- [x] `/api/simulate` → real bytecode, decoded reverts (`PerTxCapExceeded`, `DailyCapExceeded`,
      `TokenNotAllowed`, `MandateRevoked`).
- [x] `/api/propose` → sourced allocation + refusal.
- [x] `npm test` → 38/38.
- [x] Desktop UI inspected in a browser; production flow exercised end to end.
- [x] Testnet deploy path wired; contracts tested in the local EVM.
- [ ] X thread posted (operator action).
- [ ] Form submitted (operator action).
- [ ] Fund the operator wallet from the faucet and run `scripts/deploy-testnet.mjs` (operator action).
