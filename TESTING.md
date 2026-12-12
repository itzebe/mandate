# Testing Mandate

Mandate is testnet-only. Nothing here moves real funds.

## In production, no wallet

1. Open https://mandate-smoky.vercel.app.
2. Click **Run the 60-second demo**.
3. The app sets a $5/trade, $12/day, $20 portfolio, 40% weight, 7-day mandate on TSLAc, GOOGLc,
   AMDc, and NFLXc; proposes an allocation; executes the compiled `MandateAccount` bytecode in a
   local EVM; and shows the results.

Expected: **3 allowed, 4 blocked**.

| # | Action | Result |
|---|---|---|
| 01–03 | Buy GOOGLc, AMDc, NFLXc at $3.00 | Allowed |
| 04 | Buy TSLAc at $6.00 | `PerTxCapExceeded` |
| 05 | Buy TSLAc at $4.00 | `DailyCapExceeded` |
| 06 | Buy MSTRc at $2.00 | `TokenNotAllowed` |
| 07 | Owner revokes | Info |
| 08 | Buy TSLAc at $1.00 | `MandateRevoked` |

4. Scroll to **03 / Go onchain** and click **Verify the live mandate**, or open
   https://mandate-smoky.vercel.app/#live. It reads the live Base Sepolia account
   `0x61BE598f…78d8` and shows the owner, caps, daily spend, and the 4-token allowlist. No wallet.

## One command, locally

```bash
git clone https://github.com/itzebe/mandate.git
cd mandate
npm install
npm run demo
```

Expected tail:

```
RESULT: 3 allowed, 4 blocked
OK: end-to-end mandate demo passed
```

## The test suite

```bash
npm test          # 38 assertions against the compiled bytecode
npx tsc --noEmit
npm run build
```

CI runs the same on every push: `.github/workflows/ci.yml` (Node 22, production audit, typecheck,
38 tests, demo, build).

## What the demo proves

- The mandate is enforced by `MandateAccount`, not by a prompt.
- A per-trade overage reverts `PerTxCapExceeded`.
- A daily overage reverts `DailyCapExceeded`.
- A non-allowlisted token reverts `TokenNotAllowed`.
- A post-revoke buy reverts `MandateRevoked`.
- The agent cannot expand its own allowlist.

## Deploy your own testnet stack

1. Add Base Sepolia to your wallet (chain ID 84532).
2. Get testnet ETH from https://faucet.zalalena.com/base.
3. Open the app, set a mandate, click **Deploy testnet stack**.
4. The app deploys tUSDC, mock stocks, the AMM, and `MandateAccount`, then funds the account with
   10,000 tUSDC.

## Security

This is testnet-only. Do not send mainnet funds. Report vulnerabilities via
[`SECURITY.md`](SECURITY.md).
