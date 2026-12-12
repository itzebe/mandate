# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-12

### Added

- Wallet test path: injected wallet or in-browser burner, Base Sepolia faucet link, gas balance,
  deploy transaction links, and clear rejection/insufficient-gas errors.
- Judge path in the hero and a "Test it with a wallet" section with no-wallet/with-wallet guidance.
- Live account balances (`tUSDC` + first stock) in `/api/live` and the onchain card.
- 1:43 demo video with title/end cards, captions, and voiceover (`public/demo.mp4`), plus a poster.
- Repo screenshots in `docs/`, `DEMO_SCRIPT.md`, and an `X_POST.md` draft.

### Changed

- Onchain section reframed around two judge paths: no wallet (60-second demo) and with a wallet
  (deploy/fund/buy).
- The live operator card reads balances live instead of a static balance line.

## [0.1.0] - 2026-12-11

### Added

- `MandateAccount`: owner-set allowlist, per-trade cap, rolling daily cap, aggregate portfolio
  ceiling, per-stock weight cap, expiry, and revoke.
- Sourced proposal with facts, assumptions, opinions, and explicit refusals.
- One-click owner action to add a refused ticker to the allowlist; the agent never expands its own
  permission.
- Local EVM simulation of the real compiled bytecode with decoded allow/deny results.
- `TestnetFactory`, `TestnetRouter`, `TestnetAmm`, and mock tokens for Base Sepolia.
- `scripts/deploy-testnet.mjs` operator deployment and a live Base Sepolia proof on the site.
- `llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml`, JSON-LD, and `AGENTS.md`.

### Changed

- Testnet-only build; the mainnet execution path was removed.
- Refusal is actionable instead of a dead end.

### Fixed

- Source citation in the refusal is a clickable link.
- Build no longer ignores TypeScript errors.

### Security

- Secrets live only in `.env.local`; the testnet deployer key is never committed.
- The agent cannot add a ticker to its own allowlist.

[0.1.0]: https://github.com/itzebe/mandate/releases/tag/v0.1.0
