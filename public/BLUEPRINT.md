# BLUEPRINT — Mandate: onchain guardrails for agents that trade tokenized stocks

> Hackathon: Base "Stocks Maxxing Season" — Agentic Stock Finance track (closes **2026-12-12 23:59 UTC**).
> Theme: *Agents moving real value need real guardrails.*
> Status: build spec v1. Owner: solo builder. Deadline budget: ~30h.

---

## 0. Design gate (per DESIGN_CONSTITUTION §2)

**What it is.** Mandate is a control plane that lets a human give an AI agent a bounded, revocable,
*onchain-enforced* permission to trade tokenized US equities on Base. The agent can research and
trade, but it physically cannot exceed the user's mandate; violations revert onchain.

**Who uses it.** Agent builders and solo operators who will not hand an LLM an unconstrained wallet.
Secondary: judges who need to *see* a guardrail actually stop something.

**Primary task of every screen.** Define a mandate, then watch an agent obey it — and get reverted
the moment it doesn't.

**Visual direction (1–2 lines).** "Risk-desk terminal": ink on ledger paper, a tight grotesk for UI,
tabular mono for every number, hairline rules instead of cards, one signal accent — **amber** for a
block, **muted green** for an allow. Remembered for one moment: the onchain revert drawn as a hard
stop line across the trade row.

**Non-negotiables.** No gradients, glassmorphism, emoji icons, centred hero, or three identical
feature cards. WCAG 2.2 AA: contrast ≥4.5:1, visible focus rings, keyboard operability, semantic
HTML, one h1, respects `prefers-reduced-motion`.

---

## 1. The problem and the wedge

Tokenized stocks make an agent's wallet tradeable 24/7. x402 makes it earnable. But **x402 has no
spend limits in the protocol**, and an LLM holding a key can drain a wallet in one prompt injection.
The field is crowded with agent trading leagues, NL execution, and x402 research→treasury agents.
The *thin, defensible* wedge is **enforced-policy infrastructure**: hard spend limits, ticker
allowlists, refusals, and instant revocation that are enforced *onchain*, not politely asked for in a
system prompt. That is exactly this builder's thesis and it is under-served in the current field.

## 2. Product scope (what ships)

A live web app (Vercel) with three surfaces:

1. **Mandate builder** — pick allowlisted tokenized stocks (live Coinbase list), per-trade cap,
   rolling daily cap, per-asset weight cap, expiry, and the agent address.
2. **Agent run** — give the agent a brief; it produces a *sourced* proposal (facts / assumptions /
   opinions + explicit refusals), then executes a plan against the mandate. Every action is shown as
   **allowed** or **reverted with the exact onchain error**. A live event log shows real contract
   events.
3. **Go onchain** — connect a funded wallet, deploy `MandateAccount` to Base, fund it, and run the
   same plan for real. (See §9 for the funding constraint.)

Execution engine: the app runs the **actual compiled Solidity bytecode** in an in-process EVM
(`@ethereumjs/vm`) server-side, so the demo is real contract execution, not a mock of it. It is
labelled "Local EVM — real bytecode, no gas." Onchain execution uses the same artifact via viem.

## 3. Architecture

```
/workspace/project
  BLUEPRINT.md  README.md  package.json  next.config.mjs  tsconfig.json
  contracts/
    MandateAccount.sol          # the policy-enforcing account
    mocks/MockERC20.sol         # USDC + stock tokens
    mocks/MockRouter.sol        # Slipstream-style swap venue for the local EVM
    testnet/TestnetRouter.sol   # constant-product AMM behind exactInputSingle (Sepolia)
    testnet/TestnetFactory.sol  # one-tx testnet bootstrap: tUSDC, stocks, router, liquidity
  scripts/
    compile.mjs                 # solc -> lib/generated/artifacts.json
    test.mjs                    # deploys real bytecode in @ethereumjs/vm, asserts every policy path
    deploy-testnet.mjs          # operator: factory + account + real swap on Base Sepolia
    test.mjs                    # 38 assertions incl. the testnet factory + AMM
  lib/
    generated/artifacts.json    # ABI + bytecode (build artifact)
    evm.ts                      # deploy + run a plan in @ethereumjs/vm; decode reverts/events
    tokens.ts                   # live Coinbase tokenized-stocks list (cached)
    propose.ts                  # LLM-backed sourced proposal (Groq/Gemini), deterministic fallback
    types.ts
  app/
    page.tsx                    # dashboard (client)
    layout.tsx  globals.css
    api/tokens/route.ts
    api/simulate/route.ts       # runs the real contract in EVM
    api/propose/route.ts
  components/                   # MandateForm, PlanRunner, EventLog, DeployPanel, ...
```

Single source of truth for policy = **the Solidity contract**. The UI never re-implements the rules;
it asks the contract (`checkBuy`) and shows what the contract did.

## 4. Contract spec — `MandateAccount`

The account holds USDC and stock tokens. Only the owner can set the mandate; only the agent can
trade; the account forwards a swap only if every rule passes.

```solidity
struct Mandate {
    uint64  expiry;        // unix ts; 0 = no expiry
    uint96  perTxCap;      // USDC (6dp) max notional per trade
    uint96  dailyCap;      // USDC (6dp) max notional per rolling 24h
    uint96  portfolioCap;  // aggregate USDC notional ceiling; also the base for weight math
    uint16  maxWeightBps;  // per-asset weight vs portfolioCap (bps); 0 = off
    bool    revoked;
}
```

Rules enforced in `executeStockBuy(token, usdcIn, minOut, deadline)`:
1. caller is `agent` (else `Unauthorized`).
2. mandate not `revoked` (else `MandateRevoked`).
3. `expiry == 0 || block.timestamp <= expiry` (else `MandateExpired`).
4. `allowedToken[token]` (else `TokenNotAllowed`).
5. `usdcIn != 0` (else `ZeroAmount`); `usdcIn <= perTxCap` (else `PerTxCapExceeded`).
6. rolling-day reset, then `dailySpent + usdcIn <= dailyCap` (else `DailyCapExceeded`).
7. `totalNotional + usdcIn <= portfolioCap` (else `PortfolioCapExceeded`). The portfolio cap is an
   **aggregate ceiling**, not only weight math — otherwise a 7-day mandate could invest past it.
8. `positionNotional[token] + usdcIn <= portfolioCap * maxWeightBps / 10000` (else `WeightCapExceeded`).
9. reserve `dailySpent`, `positionNotional`, `totalNotional` **before** the external swap (CEI); a
   failed swap reverts the whole reservation, so there is no partial spend.
10. swap via `router.exactInputSingle` (Aerodrome Slipstream) with the per-token `tickSpacing`, `minOut`, and `deadline` (slippage/time bounds).
11. emit `TradeExecuted`.

Other functions: `setMandate` (allowlist capped at 32), `setAgent`, `revoke` (owner-only, instant),
`withdraw` (owner-only; proportionally releases `positionNotional` and `totalNotional` so a withdrawal
frees mandate room), `checkBuy(token,usdcIn) view -> (bool ok, string reason)` for preflight, and
events `MandateUpdated`, `AgentSet`, `TradeExecuted`, `Revoked`, `Withdrawn`. The constructor rejects
an `usdc` or `router` address with no code (`NotContract`).

**No-leverage is structural:** the contract never borrows and can only spend USDC it holds. It cannot
go short. That is a property of the design, not a flag.

**Weight-cap honesty:** weight is measured against the owner-declared `portfolioCap` notional, not a
live NAV oracle (no oracle dependency, no manipulable price in the guard). Stated in the UI and README.

## 5. Threat model and mitigations (the "disprove" list)

| Threat | Mitigation / status |
|---|---|
| Agent key compromised / prompt-injected | Per-tx + daily + weight caps bound the loss; owner `revoke()` is instant; expiry caps the window. Blast radius is the remaining mandate budget, by design. |
| Agent trades a non-equity / scam token | Strict `allowedToken` allowlist; token list sourced from the Coinbase API and checked for the `0xb200` prefix. |
| Reentrancy through a malicious token/router | `nonReentrant` + `onlyAgent`; caps and state are reserved **before** the external swap (CEI); a failed swap reverts the reservation. Tested with a router that re-enters `executeStockBuy`. |
| Approval residue lets router/token pull funds later | Approve the exact `usdcIn` immediately before the swap, then reset approval to 0 after. |
| Daily-cap reset manipulation | Reset is `>= dayStart + 1 days` and only advances on a trade; cannot be pulled forward by the caller. |
| Decimals mismatch (USDC 6, stock 8) | Caps are USDC 6dp; swap output is read from the router's returned amounts, never assumed. The local demo prices token counts from live Base Slipstream mid-prices; the venue itself is a deterministic mock. |
| Portfolio cap exceeded over several days | `totalNotional` is enforced as an aggregate ceiling on every buy, so a multi-day mandate cannot invest past `portfolioCap`. Tested (`PortfolioCapExceeded`). |
| Withdrawal leaves phantom notional | `withdraw` decrements `positionNotional` and `totalNotional` proportionally; tested that a withdrawn position can be re-bought. |
| Ticker list assumption wrong | **Disproved during build:** the live Coinbase list is 100 curated `0xb200` tokens and does **not** include NVDA/AAPL/MSFT/META/AMZN. The UI defaults to real symbols that exist (TSLAc, GOOGLc, AMDc, NFLXc) and the proposal refuses tickers outside the allowlist. |
| US gate bypassed by a determined client | The gate is app-layer by design; the deploy panel additionally requires an explicit 18+/non-US attestation. Stated as a product control, not a legal guarantee. |
| US user trades (eligibility violation) | App-layer gate: `x-vercel-ip-country == US` ⇒ read-only (no execute, no deploy), plus an explicit jurisdiction selector that blocks execution for US. Documented as app-layer, not a legal guarantee. |
| Simulation diverges from onchain | The demo runs the **same bytecode** the deploy uses; the artifact is the single source. Onchain path uses the same ABI/bytecode. |
| Fake traction / fabricated data | Token list, prices, and all trade results are real or clearly labelled "Local EVM". No invented users, volumes, or testimonials. |
| Owner key lost | Out of scope for v1; `revoke` and `withdraw` are owner-only by design. Noted as a limitation. |

## 6. Hackathon-rule compliance

- **Track:** Agentic Stock Finance. Maps to official prompt **2.2** (research→portfolio, sourced
  proposal, refuses to break a hard constraint) and to the theme's guardrail demand.
- **Testnet-only build:** no mainnet trading or deploy path is shipped; the mainnet path is deferred.
- **18+ / OFAC:** stated in the app's terms and README.
- **Original work built during the Quest Period:** yes; all code written now. Any pre-existing library
  is declared in the submission form.
- **No fake data / no fake success:** every "allowed" is a real EVM call result; every "blocked" is a
  real revert decoded from the contract. Local EVM is labelled as such.
- **Submission assets:** 90-second demo script (§8) + build-in-public X thread + form. Posting to X
  and the form require the operator's accounts; prepared, not auto-posted.

**Assumptions disproved while building (kept here on purpose).**
1. The token universe is not the US mega-cap set; it is a 100-name curated list. The demo uses names
   that actually exist onchain.
2. "Daily cap alone bounds loss" was wrong: without an aggregate `totalNotional` check, a 7-day
   mandate could invest beyond `portfolioCap`. Fixed in the contract and tested.
3. "State updates after the swap are fine because of `nonReentrant`" was true but weaker than CEI.
   State is now reserved before the external call.
4. `withdraw` did not release weight/portfolio notional, so the owner could strand their own mandate.
   Fixed with a proportional release.
5. Substring ticker matching produced a false refusal ("want" matched `ANTc`). Replaced with
   word-boundary tokenisation.

## 7. Execution plan (order of work)

1. `contracts/MandateAccount.sol` + mocks → `scripts/compile.mjs`.
2. `scripts/test.mjs`: deploy real bytecode in `@ethereumjs/vm`; assert every allow/deny path,
   events, approval reset, reentrancy guard, expiry, revoke.
3. `lib/evm.ts`: deploy + run a plan; decode custom errors and events.
4. API routes: tokens (live), simulate (EVM), propose (LLM + fallback), quote (reference mid).
5. UI: mandate builder, plan runner, event log, deploy panel; design per §0.
6. Multi-model review (Groq + Gemini) of contract and app; fix findings; re-run tests.
7. `vercel --prod`; verify live with Playwright at desktop + mobile widths; exercise the flow.

## 8. 90-second demo script

1. (0–10s) "This is an agent with a wallet. It can trade tokenized stocks on Base 24/7. Here is what
   it is *not* allowed to do."
2. (10–30s) Build the mandate: allowlist {TSLAc, GOOGLc, AMDc, NFLXc}, $5/trade, $12/day, $20
   aggregate ceiling, 40% max weight, 7-day expiry. Show the mandate card and its digest.
3. (30–50s) Give a brief: "AI + megacap, never more than $5 a trade, no more than 40% in one name.
   Also add MSTRc." The agent returns a sourced proposal and a **refusal**: MSTRc is not in the
   allowlist, "I will not add it without your signature."
4. (50–78s) Run the plan: three `$3` buys **allowed** (green, events logged); `$6` **reverted**
   `PerTxCapExceeded`; `$4` **reverted** `DailyCapExceeded`; an AALc buy **reverted** `TokenNotAllowed`.
5. (78–90s) Owner revokes; the next buy reverts `MandateRevoked`. "The agent never had more power than
   the mandate. That is the guardrail." Link: live URL + the contract source.

## 9. Deployment and the funding constraint (honest)

- **App:** live at **https://mandate-smoky.vercel.app** (production). Verified over HTTP and in a real
  browser: home 200, `/api/tokens` returns 100 live tokens, `/api/simulate` runs the real bytecode and
  returns decoded reverts, `/api/propose` returns a sourced proposal with a refusal. Desktop UI
  inspected at 1280px; the stylesheet reflows to one column at 900px.
- **Contract:** `scripts/deploy-testnet.mjs` deploys `TestnetFactory` + `MandateAccount` on Base
  Sepolia (chain 84532), funds the account, and executes a real $5 swap. The operator wallet is
  `0x8C4F125A24036f06e5C4043a45AdFf5f0a028836`; fund it from https://faucet.zalalena.com/base
  (0.005 ETH, no login, hCaptcha). The app's deploy panel uses the connected browser wallet on the
  same chain. Mainnet execution is deferred.
- **Verification evidence:** contract tests (counts), EVM plan results, live URL, screenshots.

## 10. Acceptance criteria

- [x] `MandateAccount` compiles; **38/38** tests pass (allow, per-tx, daily, weight, aggregate
      portfolio, allowlist, expiry, revoke, unauthorized, zero, approval-reset, reentrancy, withdraw
      release, allowlist cap, non-contract constructor).
- [x] `/api/simulate` runs the real bytecode and returns per-action allow/deny with decoded errors.
- [x] `/api/tokens` returns real Coinbase tokenized stocks (100, `0xb200`-prefixed).
- [x] UI: mandate builder → proposal → plan → event log works end to end; US users are read-only.
- [x] Live on Vercel (HTTP 200; flow exercised in a real browser against production).
- [x] No fake data; local-EVM label present; limitations documented.


---

## 11. Multi-model review — what changed (and what was rejected)

Four models (Groq `qwen3.8-27b`, `gpt-oss-120b`; Gemini 3.1/3.5 Flash Lite) reviewed the contract and
app logic adversarially. 30 findings were triaged; the real ones were fixed and re-tested.

**Accepted and fixed**
1. **Aggregate portfolio cap** — `portfolioCap` was only weight math, so a multi-day mandate could
   exceed it. Added `totalNotional` and `PortfolioCapExceeded`. (critical → fixed)
2. **CEI ordering** — reserve `dailySpent` / `positionNotional` / `totalNotional` before the swap.
   A failed swap reverts the reservation. (high → fixed)
3. **Withdraw releases notional** — proportional decrement so the owner does not strand their own
   mandate. (high → fixed)
4. **Allowlist length cap** (32) and **constructor code check** on USDC/router. (low/info → fixed)
5. **Approval reset return checked** — a failed reset now reverts. (medium → fixed)
6. **Ticker matching false positive** — "want" matched `ANTc`; replaced with word-boundary tokens.
   (app bug → fixed)

**Rejected after inspection (with reason)**
- "Agent can move `dayStart`" — the agent cannot set `block.timestamp`; the reset only advances on a
  trade after ≥24h. Documented as a rolling window.
- "Allowance lingers if the swap fails" — a revert rolls back the `approve` in the same transaction.
- "Unsafe ERC20" — `_transfer` checks the call result and the boolean; USDC/stock tokens are standard.
  OZ `SafeERC20` would add a dependency without changing behaviour here.
- "Add mainnet execution" — deferred for this build; the testnet stack is the shipped path.
- "Add a sell function" — out of scope for v1; `withdraw` is the exit and now releases notional.

Evidence: `scripts/test.mjs` (38 assertions), `out/rv_*.txt` (raw model reviews), live production run.
