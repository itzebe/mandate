# Security policy

## Supported versions

`main` is the only supported branch. This is a testnet-only reference implementation; no mainnet
funds are at risk.

## Reporting a vulnerability

Do not open a public issue. Use GitHub private vulnerability reporting:

https://github.com/itzebe/mandate/security/advisories/new

Include:

- The affected file, function, and commit.
- A minimal reproduction or PoC.
- The impact and the conditions required.
- Whether the issue affects the contracts, the simulation, the API, or the UI.

## Scope

In scope:

- `contracts/MandateAccount.sol` and the testnet contracts.
- `lib/evm.ts`, `lib/mandate.ts`, `lib/simulate.ts`.
- `app/api/*` route handlers.
- The deploy path in `scripts/deploy-testnet.mjs`.

Out of scope:

- The mock tUSDC, mock stock tokens, and the constant-product testnet AMM.
- Public RPC rate limits and faucet availability.
- UI copy and visual polish.
- Anything requiring mainnet funds.

## Response

We aim to acknowledge within 72 hours and triage within 7 days. Please give us a reasonable
window to fix the issue before public disclosure.

## Safe harbor

We will not pursue legal action for good-faith research that follows this policy and does not
access other users' data, degrade the service, or move funds it does not own.
