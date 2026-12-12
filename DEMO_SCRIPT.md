# Demo video — Mandate

**Produced:** https://mandate-smoky.vercel.app/demo.mp4  
**File:** `public/demo.mp4` · 1:43 · 1280×720 · H.264/AAC · voiceover + captions  
**Poster:** `public/demo-poster.jpg`  
**Voice:** edge-tts `en-US-AriaNeural`, rate −5%. Any narrator can read the same script.

## Voiceover

AI agents can now trade tokenized stocks around the clock. The problem is not intelligence. It is permission.

Mandate is an onchain mandate account for agents that trade tokenized stocks on Base. The owner sets the allowlist, the per-trade cap, the daily cap, the portfolio ceiling, the weight cap, and an expiry. The agent can research and propose, but the contract decides what it can execute.

Run the sixty-second demo. It proposes a four-stock allocation, then executes the compiled MandateAccount bytecode. Three buys pass. A six-dollar trade reverts on the per-trade cap. A four-dollar trade reverts on the daily cap. A non-allowlisted token reverts. After the owner revokes, the next buy reverts. The agent never had more power than the mandate.

The live Base Sepolia account reads back onchain: five dollars per trade, twelve a day, twenty portfolio, forty percent weight, four stocks.

Judges can test it with a wallet too. Connect a browser wallet, or create a burner test wallet. Get testnet ETH, deploy the stack, fund the account, and buy. Every step is a real Base Sepolia transaction.

A system prompt is not a control. The contract is. Mandate. The agent proposes. The contract decides. Live at mandate-smoky.vercel.app.

## Shot list

| Time | Scene | Caption |
|---|---|---|
| 0:00 | Title card | Mandate · Guardrails for agents that trade tokenized stocks |
| 0:07 | Hero | An agent with a wallet. A human with a mandate. |
| 0:15 | Proposal | The agent proposes a sourced allocation. |
| 0:25 | Enforced run | Three buys pass. Four violations revert. |
| 0:35 | Results | Per-trade, daily, allowlist, revoked: the contract refuses. |
| 0:55 | Live proof | Read the live Base Sepolia mandate from chain. |
| 1:05 | Wallet path | Judges can test with a wallet too. |
| 1:15 | Wallet path | Create a burner, get testnet ETH, deploy, fund, and buy. |
| 1:25 | Why onchain | A system prompt is not a control. The contract is. |
| 1:32 | End card | The agent proposes. The contract decides. |

## Re-record

```bash
npm install
npx playwright install ffmpeg          # Playwright's video muxer
# Chromium at /usr/bin/chromium, or set CHROMIUM_PATH
node scripts/record-demo.mjs           # writes /tmp/mandate-video/*.webm

FF=$(node -e "process.stdout.write(require('@ffmpeg-installer/ffmpeg').path)")
"$FF" -y -i /tmp/mandate-video/*.webm -i /tmp/mandate-voice.mp3 \
  -filter_complex "[0:v]tpad=stop_mode=clone:stop_duration=8[v]" \
  -map "[v]" -map 1:a -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p \
  -c:a aac -b:a 128k -shortest -movflags +faststart public/demo.mp4
"$FF" -y -ss 00:00:18 -i public/demo.mp4 -frames:v 1 -q:v 2 public/demo-poster.jpg
```

The voiceover is not committed; regenerate it from the script above with edge-tts, or record a
narration. The video is testnet-only; no real funds.
