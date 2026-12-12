# Testing Mandate

Mandate is testnet-only. Nothing here moves real funds.

No API keys are required for any judge path. The proposal summary is deterministic unless optional
Groq/Gemini keys are configured; the demo, live check, wallet path, and video are keyless.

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
   `0x61BE598f…78d8` and shows the owner, caps, daily spend, balances, and the 4-token allowlist. No wallet.

## In production, with a wallet

1. Open https://mandate-smoky.vercel.app and scroll to **03 / Test it with a wallet**.
2. Click **Connect wallet** (MetaMask, Coinbase Wallet, Rabby, or any injected EIP-1193 wallet), or
   **Use a burner test wallet**. The burner is generated in the browser and stored in localStorage;
   it is testnet-only.
3. Copy the address and click **Get testnet ETH**. Use the faucet, then click **refresh** on the gas
   balance.
4. Click **Deploy testnet stack** and confirm two transactions (factory + mandate account). You
   receive 10,000 tUSDC. The card shows the deploy tx links.
5. Click **Fund & buy on Sepolia** and confirm the tUSDC transfer and the `executeStockBuy`
   transaction. Open the buy tx on Basescan.
6. Click **clear** on the burner when you are done. The key is only in this browser.

Expected: the wallet card shows **Base Sepolia**, a non-zero gas balance, and the burner/browser mode;
the testnet card shows the factory, AMM, account, tokens, and deploy tx links; the onchain run card
shows the buy tx.

## Demo video

[Watch the 1:43 walkthrough](https://mandate-smoky.vercel.app/demo.mp4) — title/end cards, captions,
and voiceover. It shows the no-wallet demo, the live Base Sepolia proof, and the wallet/burner path.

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
