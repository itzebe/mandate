# Mandate

**Onchain guardrails for agents that trade tokenized stocks on Base.**

Live: **https://mandate-smoky.vercel.app**
Demo video: **https://mandate-smoky.vercel.app/demo.mp4** — 1:43, captions + voiceover.
Track: Base "Stocks Maxxing Season" — **Agentic Stock Finance** ($20–21K).

[![CI](https://github.com/itzebe/mandate/actions/workflows/ci.yml/badge.svg)](https://github.com/itzebe/mandate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
[![Live](https://img.shields.io/badge/live-mandate--smoky.vercel.app-black.svg)](https://mandate-smoky.vercel.app)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/itzebe/mandate)

---

## For AI agents

- [`llms.txt`](llms.txt) — concise project map for LLM crawlers.
- [`llms-full.txt`](https://mandate-smoky.vercel.app/llms-full.txt) — README, AGENTS, TESTING, DEMO_SCRIPT, and SUBMISSION in one file.
- [`AGENTS.md`](AGENTS.md) — build/test/deploy commands, architecture, and invariants.

## Test it

- **Watch the demo:** [1:43 walkthrough](https://mandate-smoky.vercel.app/demo.mp4) with title/end cards, captions, and voiceover.
- **Live, no wallet:** [open the app](https://mandate-smoky.vercel.app) and click **Run the 60-second demo**. It sets a mandate, proposes an allocation, executes the compiled `MandateAccount` bytecode in a local EVM, and shows **3 allowed, 4 blocked** with the exact revert reasons.
- **With a wallet:** scroll to **03 / Test it with a wallet**. Connect MetaMask, Coinbase Wallet, Rabby, or any injected wallet, or create an in-browser burner; get Base Sepolia ETH; deploy the stack, fund the account, and buy. Real testnet transactions.
- **Live onchain check:** [mandate-smoky.vercel.app/#live](https://mandate-smoky.vercel.app/#live) reads the Base Sepolia mandate from the chain — owner, caps, daily spend, balances, and the 4-token allowlist. No wallet.
- **One command:** `npm install && npm run demo` prints the same end-to-end flow.
- **No API keys required:** the demo, live check, wallet path, and video run keyless. The proposal summary is deterministic unless optional Groq/Gemini keys are configured.
- **Tests:** `npm test` — 38 assertions. CI runs typecheck, production audit, tests, demo, and build.
- **Codespace:** [open in GitHub Codespaces](https://codespaces.new/itzebe/mandate) and run `npm run demo`.

See [`TESTING.md`](TESTING.md) for the full guide.

## Screenshots

| Hero | Enforced run |
|---|---|
| ![Mandate hero](docs/screenshot-hero.png) | ![3 allowed, 4 blocked](docs/screenshot-run.png) |
| **Live onchain proof** | **Test with a wallet** |
| ![Live Base Sepolia proof](docs/screenshot-live.png) | ![Wallet test path](docs/screenshot-wallet.png) |

![Demo video section](docs/screenshot-demo.png)

## The problem

Tokenized stocks give an AI agent a wallet that can trade 24/7. x402 lets it earn. But the
protocol has no spend limits, and an LLM holding a key can be drained by one prompt injection.
Agent trading leagues and NL execution are crowded; **enforced policy** is not.

Mandate is the control plane: a human gives an agent a bounded, revocable permission to trade a
short allowlist of tokenized stocks, inside per-trade, daily, and aggregate portfolio caps, with an
expiry. The agent can research and propose, but it **physically cannot** exceed the mandate —
violations revert in the contract, not in a system prompt.

## What the app does

1. **Mandate builder** — pick from the live Coinbase tokenized-stocks list (100 `0xb200…` contracts),
   set per-trade cap, daily cap, aggregate portfolio ceiling, per-stock weight cap, and expiry.
2. **Sourced proposal** — a brief produces an allocation with **facts / assumptions / opinions**,
   cited sources, and explicit **refusals** (a requested ticker outside the allowlist is refused,
   not silently added). The refusal is actionable: the owner can add the ticker to the allowlist
   with one click; the agent never expands its own permission.
3. **Run against the mandate** — every action is executed against the **real compiled
   `MandateAccount` bytecode** in an in-process EVM. Allowed actions emit events; violations revert
   with the exact custom error (`PerTxCapExceeded`, `DailyCapExceeded`, `PortfolioCapExceeded`,
   `TokenNotAllowed`, `MandateExpired`, `MandateRevoked`).
4. **Go onchain** — connect a browser wallet or create an in-browser burner, get Base Sepolia ETH, then one click deploys the full testnet stack (tUSDC, mock stock tokens, a real constant-product AMM with seeded liquidity, and `MandateAccount`). Fund and buy through the mandate. This build is testnet-only; the mainnet path is deferred.

## Networks

| Network | Venue | Assets | Cost |
|---|---|---|---|
| **Base Sepolia** | `TestnetRouter` constant-product AMM, seeded at the live mainnet reference mid | tUSDC + mock stock tokens, 10,000 tUSDC minted to the agent | free testnet ETH |

Mainnet execution is intentionally removed for this build.

## Contract rules (`contracts/MandateAccount.sol`)

`executeStockBuy(token, usdcIn, minOut, deadline)` reverts unless all hold:

| Check | Error |
|---|---|
| caller is the agent | `Unauthorized` |
| not revoked | `MandateRevoked` |
| `expiry == 0` or not past | `MandateExpired` |
| token is allowlisted | `TokenNotAllowed` |
| `0 < usdcIn <= perTxCap` | `ZeroAmount` / `PerTxCapExceeded` |
| rolling 24h `dailySpent + usdcIn <= dailyCap` | `DailyCapExceeded` |
| `totalNotional + usdcIn <= portfolioCap` | `PortfolioCapExceeded` |
| `positionNotional[token] + usdcIn <= portfolioCap * maxWeightBps / 10000` | `WeightCapExceeded` |

State (`dailySpent`, `positionNotional`, `totalNotional`) is reserved **before** the external swap
(CEI); a failed swap reverts the reservation. Approval is exact and reset to 0 after. `revoke()` is
owner-only and instant. `withdraw()` releases notional proportionally so the owner can re-use the
mandate. The constructor rejects a USDC/router address with no code. Allowlist is capped at 32.

## Real vs simulated (honest)

- The demo runs the **same artifact** the deploy path uses. It is labelled **Local EVM — real
  bytecode, no gas**. Nothing is broadcast.
- The local swap venue is a deterministic mock, but token *counts* are priced from live Base Slipstream mid-prices; caps are USDC notional and behave identically on every venue.
- **Base Sepolia** execution is a real onchain AMM (`TestnetRouter`, constant product, 0.3% fee) seeded at the live mainnet reference mid. The mainnet path is deferred.
- The onchain deploy panel is real (viem → Base Sepolia). It needs testnet ETH for gas. The operator
  wallet below is funded from the faucet; `scripts/deploy-testnet.mjs` deploys the stack and executes
  a real swap.
- Weight is enforced against the **owner-declared portfolio cap**, not a live NAV oracle.

## Testnet operator wallet

- Address: `0x8C4F125A24036f06e5C4043a45AdFf5f0a028836`
- Faucet: https://faucet.zalalena.com/base — claim **0.005 Base Sepolia ETH** (no login, no mainnet
  balance, hCaptcha).
- Then: `node scripts/deploy-testnet.mjs` deploys the factory, the account, funds it, and executes a
  real $5 swap on Base Sepolia.

## Live Base Sepolia deployment

Real transactions, no mainnet spend.

- Factory: https://sepolia.basescan.org/address/0x5E81DE1c8cA2aF6384De637753C6eEBC0f39a409
- tUSDC: https://sepolia.basescan.org/address/0xd3b8cf8f270C28E117E2a58eBCd48368C69eB8bb
- Testnet AMM: https://sepolia.basescan.org/address/0x1da8a1C69FA9a60b6fd0136053870ac453311380
- MandateAccount: https://sepolia.basescan.org/address/0x61BE598fFDA308D95264f7A2A20Bd71FEe4B78d8
- Fund tx: https://sepolia.basescan.org/tx/0x921ebb1ff08539dafdcd80700070cb5aad5d69bb42176fd40ae0fd489e358ab3
- $5 TSLAc buy tx: https://sepolia.basescan.org/tx/0x68910cec44f3eba85b36acb7949902f227f7832ff9ed6af21a75c82228e1e08f
- Result: the account holds **95 tUSDC + 0.0141829 TSLAc**.

## Run locally

```bash
npm install
npm run demo         # one-command end-to-end proof
npm run dev          # http://localhost:3000
```

## Verify

```bash
npm test             # 38/38 assertions against real bytecode in @ethereumjs/vm
npm run demo         # end-to-end: proposal + allowed/blocked run
npm run compile      # solc -> lib/generated/artifacts.json
npm run build        # prebuild compiles, then next build
```

`npm test` covers: allow path + events + approval reset, per-trade cap, daily cap, aggregate
portfolio cap, weight cap, token allowlist, zero amount, unauthorized caller, expiry, revoke,
`checkBuy` reasons, reentrancy double-spend, owner-only withdraw, withdraw notional release,
invalid mandates, allowlist length cap, and non-contract constructor.

## Architecture

```
.github/                         CI, issue/PR templates, Dependabot, CODEOWNERS
AGENTS.md                        instructions for AI coding agents
TESTING.md                       test guide: live demo, one command, 38 tests
llms.txt                         LLM crawler map (site copy in public/llms.txt)
public/robots.txt                AI crawler allowances + sitemap
public/sitemap.xml               sitemap
public/llms-full.txt             generated full docs (README + AGENTS + TESTING + SUBMISSION)
public/demo.mp4                  1:43 demo video (voiceover + captions)
public/demo-poster.jpg           video poster
public/og.png                    1200x630 social preview card
docs/screenshot-*.png            hero, enforced run, live proof, wallet path
scripts/record-demo.mjs          Playwright demo video recorder
scripts/shots.mjs                clean repo screenshot capture
scripts/og.mjs                   render the social preview card
contracts/MandateAccount.sol     policy-enforcing account
contracts/mocks/Mocks.sol        USDC/stock tokens + Slipstream-style router (local EVM only)
scripts/compile.mjs              solc -> lib/generated/artifacts.json
scripts/test.mjs                 real-bytecode test suite
scripts/demo.ts                  end-to-end demo (proposal + allowed/blocked run)
scripts/llms.mjs                 generate public/llms-full.txt
scripts/deploy-testnet.mjs       operator: factory + account + real Sepolia swap
lib/evm.ts                       deploy + run a plan in @ethereumjs/vm; decode errors/events
lib/tokens.ts                    live Coinbase tokenized-stocks list (10-min cache)
lib/propose.ts                   deterministic sourced proposal + optional Groq summary
app/api/{tokens,simulate,propose,quote}/route.ts
app/page.tsx                     dashboard
components/DeployPanel.tsx       viem testnet deploy (tUSDC, stocks, AMM, MandateAccount)
```

## Hackathon compliance

- **Track:** Agentic Stock Finance. The agent researches, proposes with sources, refuses to break a
  hard constraint, and trades only inside the mandate.
- **Testnet-only build:** no mainnet trading or deploy path is shipped. The simulation and the
  Sepolia stack are open to everyone; the mainnet path is deferred.
- **No fake data:** token list is live; every allowed/blocked result is a real EVM result; the local
  engine is labelled.
- **Built during the quest period.** No fabricated users, volumes, or testimonials.

## Repository standards

MIT licensed. CI runs the type-check, the 38 contract assertions, the end-to-end demo, and a
production build on every push. The repo includes issue and PR templates, a security policy, a code of conduct, Dependabot,
CODEOWNERS, `AGENTS.md` for AI contributors, and `llms.txt` / `llms-full.txt` for LLM crawlers.

## Multi-model build

Four models were used for adversarial review (Groq `qwen3.8-27b`, `gpt-oss-120b`; Gemini 3.1/3.5
Flash Lite). Real findings were fixed and re-tested; false positives were rejected with reasons.
See `BLUEPRINT.md` §11 and `out/rv_*.txt`.

In the product, the proposal summary uses a provider chain — Groq `qwen3.8-27b` → Gemini 3.5/3.1
Flash Lite → deterministic — and the UI shows which model wrote the sentence. Allocation and
refusals are always deterministic and never model-authored.

## Limitations

- No live NAV oracle; sizing uses the live reference mid, weight is notional.
- No sell path in v1; `withdraw` is the exit.
- Owner key loss is out of scope.
- Testnet only: mainnet execution is deferred.
- The Sepolia AMM is seeded at the mainnet reference mid; it is not real stock liquidity.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). By participating you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately via
[`SECURITY.md`](SECURITY.md).

## License

MIT — see [`LICENSE`](LICENSE).
