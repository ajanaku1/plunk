# Plunk on Solana and Robinhood Chain: frontend plan (engineering version)
2026-12-09. Status: PLANNED. Nothing here is built. This PR is docs only; no code changes until the decisions in FOR-FOUNDER.md are answered.

Evidence base (read today): repo ajanaku1/plunk main 75d888f (shallow clone), PR states from the public GitHub API, PR #8 diff stat and `specs/002-solana-launch/spec.md`, a whole-word NEAR grep of `app/`. NOT read: each component's source (rows below come from file names and hit counts, so each row gets a real read before its build). The founder's plan artifact could not be opened; the six screenshots and spec decisions S15 to S20 agree with each other.
`gh` is unusable (hemjay07 token invalid, mujeeb-07 timed out); public git and API work.

## Where the repo stands
- PR #5 (the Board, Stage, share cards) and #6 (stage follow-ups) are MERGED. #7 (reduced-motion stage) is open. #8 "Solana boxes, phase 1: contract" is open, updated today.
- PR #8 is built on the older model: the auction stays on NEAR and only the coin lives on Solana (spec top paragraph, bids funded through 1Click). The founder's 9 Dec plan makes the auction native on Solana. Its frontend files (`SolBidPanel`, `SolLive`, `RewardsPanel`, the NEAR|Solana picker in `MakeForm`, `/rewards`) are therefore partly obsolete. Question for engineering below.
- NEAR footprint on main: 48 non-test files, 120 whole-word hits. Biggest: `terminal/SwapPanel.tsx` 9, `terminal/Rewards.tsx` 6, `make/MakeForm.tsx` 6, `lib/format.ts` 5, `box/BidPanel.tsx` 5, `app/docs/page.tsx` 5.

## Page by page (K kept, C changed, H held until phase 3, R removed)
| Surface | Files | Plan |
|---|---|---|
| Home `/` | `components/home/*`, `board/*` | K board layout, flip tiles, 3D Peek, coins. C Hero copy (3 NEAR hits), amounts in SOL, chain tag on each row, new "Boxes open now" strip with live countdowns and a Get alerts entry. R NEAR wording. |
| Room `/box/[id]`, all states | `box/BoxView, Stage, Banner, Identity, BidPanel, XChainPanel, OpeningPanel, RevealPanel, ClaimsPanel, DevPanel, TaxCard, Tabs` | K stage, replay, state machine, one-price receipt. C BidPanel and Identity to SOL, wallet prompt by chain, XChainPanel becomes one "you pay" line (1Click), ClaimsPanel claims from the program on the coin's chain. H ETH wallet, Robinhood Chain fee-split text in TaxCard. R NEAR amounts. |
| Coin / trade | `terminal/SwapPanel (9), Rewards (6), MarketRow, PriceChart, TradesFeed` | K chart, trades. C swap becomes Meteora link-out (spec phase 3), holder rewards paid in the pool's quote token or the creator-chosen currency, claimed with the holder's own wallet, 12 h epochs. H Uniswap versions. R NEAR-paid rewards. |
| Launch `/make` | `make/MakeForm (6)` | K live board-row preview, coin art, form logic. C chain picker Solana, Robinhood Chain, Both (Robinhood Chain and home-chain control behind an off-by-default flag until phase 3), raise cap 5 SOL, holder-share toggle plus payout currency, cost of "Both" stated before commit. R NEAR as a coin chain. Scheduled start time: engineering question, not assumed. |
| You `/u/[account]` | `profile/Profile (4)`, `lib/profile.ts` | K coin stacks, flip tiles. C account is a Solana address, then ETH at phase 3. |
| Rules `/docs` | `app/docs/page.tsx (5)` | C rewrite in plain words for the new model; dated "what Plunk does not know yet" section from the plan's risk table. No safe, audited or verified wording. |
| Rewards `/rewards` (PR #8) | `rewards/RewardsPanel`, `api/rewards/*` | C rebuild on the coin's chain, no relayer; wait for engineering on #8. |
| Shell, wallet, meta | `Shell.tsx`, `providers/near-provider.tsx`, `layout.tsx (4)`, `opengraph-image.tsx (3)` | R NEAR provider (first commit). C Solana wallet provider, then Ethereum at phase 3. Meta and OG image drop NEAR. |
| Share cards | `lib/sharecard.ts (3)` | K design. C chain tag, SOL amounts, rendered live so they never go stale. |
| Opening film | the opening film recorder and its fixture (kept outside this repo), two mp4s | C fixture and captions say NEAR coins; re-record on Solana data once the Solana UI exists. H film until then. Music licence still unverified. |
| Intro, replay, 404, error | `Stage`, `docs` | K; copy scan for NEAR and for stale numbers. |

## Alerts (own section)
- One feed we own: coin, chain, closes-at. It drives the in-app strip, web push, and bot posts to X and Telegram.
- Grammar fixed: OPEN, 60 SECONDS LEFT, CLEARED with the price. Three pings at most; user can pick "open only".
- Post image is the live share card; link deep-opens the Room with the right wallet prompt.
- Accounts are created and owned by the founder. The outside sender (the inbound email) gets a draft-queue role and no keys; whether to accept is the founder's call.
- Before mainnet, posts cover test boxes and say so. No Robinhood Chain posts until phase 3. No dates for mainnet. Never "Robinhood x Plunk".
- Fallback if timeliness can't be guaranteed: results-only posts (price, bidders, replay link).

## Order inside one PR (branch from main)
1. Remove NEAR (provider, copy, strings, share card, OG). 2. Solana wallet and SOL amounts. 3. Chain picker with Robinhood Chain flag off. 4. Alerts feed UI. 5. Re-record film. 6. Ethereum wallet and Robinhood Chain surfaces at phase 3.

## Constraints carried
Never "Robinhood x Plunk"; no Robinhood Chain fee-split promise before phase 3; no safe, audited or verified; no live figures on static assets; no piggy bank, coin slot, rocket or moon; plain voice, no em dashes; one PR; state the diff size before editing.

## Open questions for engineering (not assumed)
1. PR #8's frontend assumes the NEAR-run auction. Does #8 get reworked, or does a new PR replace it? My frontend branches from whichever lands.
2. Scheduled start time per box: possible in the program, or not?
3. Bid display currency: SOL only on Solana boxes, and what does 1Click show a bidder paying in ETH?
4. Is there an alerts feed endpoint, or do we define it?
5. Robinhood Chain access limits by country (the plan says confirm with Robinhood): how does the app hide chains a user can't reach?

## Done when (for this plan)
✅ Rows above cite real files and a real NEAR grep. 📋 Founder reads this and says go. 📋 Per-file reads happen at each build step.
