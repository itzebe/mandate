# Contributing to Mandate

Thanks for helping. Mandate is a testnet-only reference implementation: an owner-set onchain
mandate that bounds what an AI agent can do with tokenized stocks on Base.

## Ground rules

- The agent never expands its own allowlist. Only an owner action or the owner wallet can.
- No mainnet execution path in this repo. Testnet only.
- Never commit secrets. `.env.local` is gitignored; `.env.example` documents the keys.
- Keep the local simulation on the real compiled `MandateAccount` bytecode.

## Setup

Requirements: Node 20+ and npm.

```bash
npm install
cp .env.example .env.local   # optional; the app works without keys
npm run dev
```

## Checks

```bash
npx tsc --noEmit
npm test          # 38 contract assertions
npm run build
```

## Architecture

- `contracts/` — Solidity sources and tests (`MandateAccount`, `TestnetFactory`, `TestnetRouter`,
  `TestnetAmm`, mocks).
- `lib/` — compile pipeline, EVM simulation, mandate encoding, live quotes, token list.
- `app/` — Next.js App Router UI and API routes (`/api/tokens`, `/api/quote`, `/api/propose`,
  `/api/simulate`).
- `components/` — `DeployPanel` and UI pieces.
- `scripts/` — compile, test, LLM docs generation, testnet deploy.

Read `AGENTS.md` for the invariant list and `BLUEPRINT.md` for the threat model.

## Pull requests

- One concern per PR. Keep unrelated refactors out.
- Include the commands you ran and their results.
- UI changes: include a screenshot at desktop and mobile widths.
- Do not weaken a test or a security control to make a check pass.
- By contributing you agree to the Code of Conduct.

## Commit style

Imperative, scoped, explain the why. Example:
`Bound the agent: reject a ticker outside the allowlist`.

## Security

Do not open a public issue for a vulnerability. Use `SECURITY.md`.
