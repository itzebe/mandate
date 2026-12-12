# Submission pack — Mandate

Live app: **https://mandate-smoky.vercel.app**
Demo video: **https://mandate-smoky.vercel.app/demo.mp4** — 1:43, voiceover + captions.
Track: **Agentic Stock Finance** (Base "Stocks Maxxing Season")
Repo: https://github.com/itzebe/mandate. Contract: `contracts/MandateAccount.sol`.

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
Ask for MSTRc when it is outside the allowlist: the agent refuses, then gives the owner a one-click
action to add it. The agent never expands its own permission. The app executes the real compiled
bytecode in a local EVM:
✅ three buys inside the mandate
❌ $6 → PerTxCapExceeded
❌ $4 → DailyCapExceeded
❌ AALc → TokenNotAllowed
Revoke → MandateRevoked

**5/6**
It is not a mock. The same artifact is live on Base Sepolia: factory, tUSDC, AMM, MandateAccount,
and a real $5 TSLAc buy. Testnet-only build; no mainnet spend. Fund tx:
https://sepolia.basescan.org/tx/0x921ebb1ff08539dafdcd80700070cb5aad5d69bb42176fd40ae0fd489e358ab3
Buy tx:
https://sepolia.basescan.org/tx/0x68910cec44f3eba85b36acb7949902f227f7832ff9ed6af21a75c82228e1e08f

**6/6**
38/38 contract assertions pass, including reentrancy, withdraw notional release, aggregate portfolio
cap, and a non-contract constructor check. Four models reviewed it adversarially; the real findings
were fixed. Live: https://mandate-smoky.vercel.app
#Base #AIAgents #RWA #Web3Security

---

## 3. Demo video (1:43 produced; 90-second cut below)

Produced video: **https://mandate-smoky.vercel.app/demo.mp4** (1:43, voiceover + captions). It shows
the no-wallet demo, the live Base Sepolia proof, and the wallet/burner path. The shorter shot list
below is a backup cut.

| Time | Shot | Voiceover |
|---|---|---|
| 0–10s | App hero, mandate card | "This is an agent with a wallet. It can trade tokenized stocks on Base 24/7. Here is what it is *not* allowed to do." |
| 10–30s | Click chips TSLAc/GOOGLc/AMDc/NFLXc; set $5/trade, $12/day, $20 ceiling, 40% weight, 7 days | "The owner sets a mandate. Allowlist, per-trade cap, daily cap, aggregate ceiling, weight cap, expiry. The contract is the policy." |
| 30–50s | Type brief; click Propose; show allocation + refusal; click the owner action | "The agent proposes a sourced allocation. It refuses MSTRc because it is not in the allowlist. It will not add it without a signature. The owner clicks once; the allowlist becomes 5/8 and the proposal includes MSTRc." |
| 50–78s | Click Run; scroll results and event log | "Now the plan. Three $3 buys pass. Six dollars reverts PerTxCapExceeded. Four dollars reverts DailyCapExceeded. AALc reverts TokenNotAllowed. Real bytecode, real reverts." |
| 78–90s | Click revoke (or show revoke row); show MandateRevoked; cut to URL | "The owner revokes. The next buy reverts MandateRevoked. The agent never had more power than the mandate. That is the guardrail." |

Recording notes: 1280×720, browser zoom 100%, no personal data on screen. This build is
testnet-only; the deploy panel uses Base Sepolia. Show the live operator card and its Basescan
transactions as the onchain proof. The header now has How it works, Build a mandate, FAQ, and
GitHub; if time allows, open `#faq` and show the mainnet/testnet and refusal answers. For judges,
the hero's **Run the 60-second demo** runs the whole flow without a wallet.

---

## 4. Submission form answers

- **Project name:** Mandate
- **Track:** Agentic Stock Finance
- **Live URL:** https://mandate-smoky.vercel.app
- **Demo video:** https://mandate-smoky.vercel.app/demo.mp4
- **One-liner:** Revocable onchain guardrails for AI agents trading tokenized stocks on Base.
- **What it does:** Mandate builder → sourced proposal with refusals → execution against the real
  `MandateAccount` bytecode → decoded allow/deny results → one-click Base Sepolia testnet stack.
- **Judge path:** the hero's **Run the 60-second demo** runs mandate → proposal → enforced run
  without a wallet (3 allowed, 4 blocked); **Verify the live mandate** reads the Base Sepolia
  account from chain; **Test with a wallet** connects MetaMask/Coinbase Wallet/Rabby or creates a
  burner, gets testnet ETH, deploys the stack, funds the account, and buys.
- **How it uses tokenized stocks:** allowlist of live Coinbase `0xb200…` tokenized-stock contracts;
  the testnet AMM implements the same `exactInputSingle` interface; caps are USDC notional. Mainnet
  Slipstream execution is deferred.
- **Wallet test:** connect an injected wallet or create an in-browser burner, get Base Sepolia ETH,
  deploy the testnet stack, fund the mandate account, and execute a real `executeStockBuy` transaction.
- **Onchain usage:** `MandateAccount.sol` executed in a local EVM for the demo; one-click Base Sepolia deploy of `TestnetFactory` (tUSDC, mock stocks, constant-product AMM, liquidity) + `MandateAccount`. Live: factory `0x5E81DE1c8cA2aF6384De637753C6eEBC0f39a409`, tUSDC `0xd3b8cf8f270C28E117E2a58eBCd48368C69eB8bb`, AMM `0x1da8a1C69FA9a60b6fd0136053870ac453311380`, account `0x61BE598fFDA308D95264f7A2A20Bd71FEe4B78d8`. Mainnet execution is deferred.
- **US compliance:** testnet-only build; no mainnet trading or deploy path is shipped. Simulation and Sepolia execution are open to everyone.
- **Original work:** yes, written during the quest period. Open-source libraries: Next.js, React,
  viem, ethers, @ethereumjs/vm, solc.
- **AI disclosure:** built with an AI agent (OpenHands); multi-model review with Groq and Gemini.
- **Multi-model in product (optional):** the proposal-summary chain Groq `qwen3.8-27b` → Gemini
  3.5/3.1 Flash Lite → deterministic. Production currently runs the deterministic path unless keys
  are configured; allocation and refusals are always deterministic. The UI labels the model.

---

## 5. Live Base Sepolia deployment

- Factory: https://sepolia.basescan.org/address/0x5E81DE1c8cA2aF6384De637753C6eEBC0f39a409
- tUSDC: https://sepolia.basescan.org/address/0xd3b8cf8f270C28E117E2a58eBCd48368C69eB8bb
- Testnet AMM: https://sepolia.basescan.org/address/0x1da8a1C69FA9a60b6fd0136053870ac453311380
- MandateAccount: https://sepolia.basescan.org/address/0x61BE598fFDA308D95264f7A2A20Bd71FEe4B78d8
- Fund tx: https://sepolia.basescan.org/tx/0x921ebb1ff08539dafdcd80700070cb5aad5d69bb42176fd40ae0fd489e358ab3
- $5 TSLAc buy tx: https://sepolia.basescan.org/tx/0x68910cec44f3eba85b36acb7949902f227f7832ff9ed6af21a75c82228e1e08f
- Result: the account holds **95 tUSDC + 0.0141829 TSLAc**.

## 6. Evidence checklist

- [x] Live production URL returns 200.
- [x] `/api/tokens` → 100 live Coinbase tokenized stocks.
- [x] `/api/simulate` → real bytecode, decoded reverts (`PerTxCapExceeded`, `DailyCapExceeded`,
      `TokenNotAllowed`, `MandateRevoked`).
- [x] `/api/propose` → sourced allocation + refusal.
- [x] `npm test` → 38/38.
- [x] Desktop UI inspected in a browser; production flow exercised end to end.
- [x] Testnet deploy path wired; contracts tested in the local EVM.
- [x] Live Base Sepolia deployment: factory, tUSDC, AMM, MandateAccount, fund tx, and a real
      $5 TSLAc buy (both receipts status 1).
- [x] Refusal owner action verified: propose → add MSTRc → allowlist 5/8 → 5-position proposal.
- [ ] X thread posted (operator action).
- [ ] Form submitted (operator action).
