# AGENTS.md

Instructions for AI coding agents working on Mandate.

## What this is

Mandate is an onchain mandate account for AI agents that trade tokenized stocks on Base. The owner
sets an allowlist, per-trade cap, rolling daily cap, aggregate portfolio ceiling, per-stock weight
cap, expiry, and revoke. The agent can propose and execute only inside the mandate. Violations
revert in `MandateAccount`.

This repository is testnet-only. There is no mainnet execution path.

## Commands

```bash
npm install
npm run compile      # solc -> lib/generated/artifacts.json
npm test             # 38 contract assertions
npm run demo         # end-to-end: proposal + allowed/blocked run
npm run demo:video   # record the 1:43 demo video (needs Chromium + Playwright ffmpeg)
npx tsc --noEmit
npm run build
npm run llms         # regenerate public/llms-full.txt
node scripts/deploy-testnet.mjs   # Base Sepolia; needs TESTNET_DEPLOYER_PK in .env.local
```

Optional runtime env: `GROQ_API_KEY` and `GEMINI_API_KEY_A/B` enable the model-written proposal
summary; without them the summary is deterministic. `BASE_RPC_URL` selects a private Base RPC.
`TESTNET_DEPLOYER_PK` is only for `scripts/deploy-testnet.mjs`. None are required for the demo,
live check, wallet path, or video.

## Architecture

- `contracts/MandateAccount.sol` — the authority. The owner sets the mandate; the agent executes.
- `contracts/Testnet*.sol` — tUSDC, mock stocks, constant-product AMM, router.
- `lib/evm.ts` — local EVM simulation of the real bytecode.
- `lib/mandate.ts` — mandate encoding and policy checks.
- `lib/live.ts` — read-only Slipstream reference prices.
- `app/api/*` — tokens, quote, propose, simulate.
- `app/page.tsx` — the builder, proposal, run, and onchain panel.
- `components/DeployPanel.tsx` — one-click Base Sepolia stack for the visitor's wallet.
- `scripts/` — compile, test, llms, deploy.

## Invariants

1. The agent never expands its own allowlist. Only an owner action or the owner wallet can.
2. The mandate is enforced in the contract, not in a prompt.
3. Testnet only. Do not add a mainnet execution path.
4. The local simulation must run the compiled `MandateAccount` bytecode, not a mock.
5. Never commit secrets. `.env.local` is gitignored.
6. Keep the refusal honest: the agent refuses an out-of-allowlist ticker and offers the owner
   action; it does not silently add it.

## Conventions

- TypeScript strict; no `any` unless a third-party type forces it.
- Next.js App Router, React 19. Semantic HTML, visible focus states, responsive at 390/820/1440.
- Comments only for non-obvious intent, invariants, or workarounds.
- One concern per change. Do not reformat unrelated code.
- Design: follow `BLUEPRINT.md` and the editorial style in `app/globals.css`.

## Verification

Run `npx tsc --noEmit`, `npm test`, `npm run demo`, and `npm run build`. For UI changes, inspect the rendered page
in a browser at desktop and mobile widths. For contract changes, add a test that fails before the
fix.

## Deployment

- Vercel: the team blocks deployments whose commit author is not the team owner. Use
  `git config user.email jonathanebi05@gmail.com` or the deploy is blocked.
- Testnet: `scripts/deploy-testnet.mjs` reads `TESTNET_DEPLOYER_PK` from `.env.local`; the faucet is
  https://faucet.zalalena.com/base (0.005 ETH).

## Docs

- `llms.txt` — concise map for LLM crawlers.
- `llms-full.txt` — full docs in one file.
- `BLUEPRINT.md` — architecture and threat model.
- `SUBMISSION.md` — hackathon pack.
- `SECURITY.md` — disclosure policy.
- `TESTING.md` — no-wallet and wallet test paths, one-command demo, and expected results.
- `DEMO_SCRIPT.md` — demo video voiceover, shot list, and re-record commands.
- `X_POST.md` — draft X post for the Stocks Maxxing submission.
