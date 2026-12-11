# Launch on Solana or NEAR · design (decided 2026-12-01)

Status: design only. Nothing here is built. Items marked UNVERIFIED have not been checked against
live docs or chains and must be checked before the phase that needs them starts.

## The change in one paragraph

The sealed auction stays on NEAR for every launch. When creating a box, the creator picks where the
coin lives: **NEAR** (today's flow, unchanged) or **Solana** (new). A Solana box creates its coin
on Solana, seeds and locks a Meteora pool there, and pays winners and refunds on Solana. Plunk's
own token, **$PLUNK, launches on Solana** through this new path. $PLUNK holders earn **NEAR**, paid
either as NEAR on Solana or as native NEAR to a NEAR account the holder links.

This replaces the Solana mirror (`specs/001-plunk-launchpad/solana-mirror.md`,
`docs/SOLANA-MIRROR.md`). A Solana box needs no bridge, so the Omni Bridge TokenDeployer request is
no longer on the critical path. Mirror phase A stays in the contract, switched off (`mirror_off`).

## Decisions (owner, 2026-12-01)

| # | Topic | Decision |
|---|---|---|
| S1 | Chains | Creator chooses NEAR or Solana per box. Both paths are maintained. |
| S2 | Solana signer | A Plunk-run keeper holds the Solana key for v1. Launch with a low raise cap per Solana box. Chain signatures later. |
| S3 | Solana coin extras | Revised 2026-12-01: every Solana coin gets the full fee split, including holders (paid in NEAR, same system as $PLUNK) and buyback (buy on Meteora, then burn or keep). Only the dev sell tax stays NEAR-only. |
| S4 | $PLUNK | Lives on Solana, launched through the Solana path. |
| S5 | $PLUNK rewards | Paid in NEAR, funded by **$PLUNK's own trading fees** only. |
| S6 | Reward destination | Each holder chooses: NEAR on Solana, or native NEAR on a linked NEAR account. |
| S7 | Solana coins' trading fees | Same model as NEAR (spec FR-016, data-model.md "Split math"): of what Plunk's position earns, the protocol takes 5/80 and the 75/80 dev share follows the creator's `split` (dev / holders / buyback), which can only move away from dev. The remaining 20% of gross is the DEX's on both chains: Rhea on NEAR, Meteora on Solana (owner, 2026-12-01). $PLUNK uses its spec split: 3% fee, holders 1% in NEAR, buyback 0.4%. |
| S8 | Solana raise cap | 1 SOL per Solana box at launch (value checked in NEAR at bid time). |
| S9 | $PLUNK reward epoch | Every 12 hours. |
| S10 | Solana vault | The owner creates and funds it. The key is never committed. |
| S11 | Pool pair (owner, 2026-12-05) | Solana coins pair with **SOL** (wSOL), not USDC: the usual memecoin pairing, and bidders already pay in SOL. 1Click dry quotes 2026-12-05: 10 NEAR → 0.515 SOL (~17 s); 0.2 SOL → 3.86 wNEAR (~22 s). Supersedes "coin / USDC" below. |
| S12 | Fee side (owner, 2026-12-05) | Pools collect fees **only in SOL** (Meteora `CollectFeeMode.OnlyB`), so every fee is already in the token that gets split. |
| S13 | Snapshots (owner, 2026-12-03) | Kept on the launchpad (`snapshots.rs`); they are the published list. Hourly job, about one hour in three snapshots, at least 3 per epoch. |
| S14 | Claim relayer (owner, 2026-12-03) | An app route submits Solana-only holders' signed claims with a dedicated NEAR relayer account; its key lives in the app's server env, set by the owner. |
| S15 | Holder rewards leave NEAR (owner, 2026-12-09) | Moving away from NEAR: nothing pays holders in NEAR any more. **$PLUNK:** its 1% holder share is bought back and **kept** (treasury), so its buyback is 1.4% of volume: 0.15% burned, 1.25% kept. **Other coins:** sharing fees with holders stays the creator's choice (the `split` as today); a holder share is paid in the pool's own quote token (SOL on Solana, ETH on Robinhood Chain) on the coin's chain. The rewards rules carry over (12-hour epochs, lowest balance in the epoch, Merkle claims), but they run on the coin's own chain, so holders claim with their own wallet and no NEAR relayer is needed. Supersedes S5, S6, S14 and the NEAR-paid part of S3; the NEAR-hosted snapshots and claims (S13) move to the coin's chain. |
| S16 | Chains (owner, 2026-12-09) | Plunk moves to **Solana and Robinhood Chain**; new launches on NEAR stop completely. Supersedes S1. Plan: https://claude.ai/artifact/4JMAuCywevmA5hDWHiyy1u |
| S17 | Kept buyback coins (owner, 2026-12-09) | Held by a multisig on each chain, and they may be sold. |
| S18 | Holder payout currency (owner, 2026-12-09) | A creator who shares fees with holders picks the currency holders are paid in; the holder share is swapped into it on the coin's chain. Refines S15. |
| S19 | Raise caps (owner, 2026-12-09) | First mainnet launches: 5 SOL per Solana box, 0.2 ETH per Robinhood Chain box (each about $300 on 2026-12-09). Supersedes S8. |
| S20 | Audit (owner, 2026-12-09) | Self-audit for now; no outside firm yet. |

## Checked 2026-12-01

| Item | Result |
|---|---|
| 1Click NEAR → Solana USDC | **Works.** Dry quote from `nep141:wrap.near` to Solana USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`): 1 wNEAR → 3.309 USDC, about 19 s. |
| NEAR token on Solana | **Exists and 1Click delivers it.** wNEAR SPL mint `3ZLekZYq2qkZiSpnSvabjit34tUkjSwD1JFuW9as9wBG` (asset `1cs_v1:sol:spl:3ZLek…`). Dry quotes: 1 → 0.941, 10 → 9.941, 100 → 99.941, so a flat cost of about 0.059 NEAR per transfer. Small claims on Solana must be batched or held until worth sending. |
| Solana USDC → wNEAR on NEAR | **Works** (the fee path for $PLUNK rewards): 10 USDC → 2.992 wNEAR, about 22 s. |
| Meteora pool with a Token-2022 coin | **Works on devnet** (2026-12-01, `keeper/devnet-run.ts`, `./verify.sh sol-2`): a Token-2022 mint with on-token metadata, minting off, takes a DAMM v2 pool with the position permanently locked in the creating transaction; winners paid once across two delivery runs. |
| Solana signature check on NEAR | **Available.** Pinned near-sdk 5.30.1 has `env::ed25519_verify(signature: &[u8; 64], message, public_key: &[u8; 32]) -> bool`, no feature flag needed in wasm. A Solana address is the ed25519 public key itself. |

Source: `https://1click.chaindefuser.com/v0/tokens` and `/v0/quote` with `dry: true`; `~/.cargo/registry/.../near-sdk-5.30.1/src/environment/env.rs:688`. Quotes are prices on that day, not guarantees.

## A Solana box, step by step

1. **Create (NEAR).** `create_box` takes `chain: "near" | "solana"`. A Solana box records the coin
   metadata, but no NEAR coin contract is deployed. Creation fee as today.
2. **Bid (NEAR, funded from anywhere).** NEAR wallets bid as today. Solana wallets bid through the
   1Click path that already exists, with one change: the bidder is identified by a **Solana
   address**, not a NEAR account (see "Bidder identity").
3. **Close, reveal, clear (NEAR).** Unchanged.
4. **Release (NEAR → Solana).** The contract keeps Plunk's 1% fee and releases the LP half of the
   raise to the keeper's bridge-out account, which swaps it to USDC on Solana through 1Click. Checked 2026-12-01 (see above).
5. **Mint (Solana).** The keeper creates the SPL coin: fixed 1B supply, 9 decimals, Metaplex
   metadata with the box image, then revokes the mint and freeze authorities.
6. **Pool (Solana).** The keeper creates a Meteora DAMM v2 pool (coin / USDC) with half the supply
   and the USDC, then permanently locks the position (decision D2 from the mirror spec still holds).
7. **Deliver (Solana).** The keeper sends each winner's coins to their Solana address, then reports
   back to NEAR: `confirm_solana(box_id, mint, pool, tx_ids)`. The box moves to Open.
8. **Refund.** Unfilled bids are refunded on the chain they came from. A Solana bidder's refund goes
   back through 1Click to their Solana address.

A NEAR winner in a Solana box must give a Solana address when bidding. A bid without one is
refused for a Solana box.

## Bidder identity

Today a bid belongs to a NEAR account, and the cross-chain quote route refuses a recipient without
one (`app/app/api/xchain/quote/handler.ts:43`). For Solana boxes the contract stores the owner as
`Owner::Near(AccountId) | Owner::Solana(Pubkey)`. Claims and refunds for a Solana owner are paid out
by the keeper, never by the owner signing on NEAR, so Solana users never need a NEAR account.

## Forwards through 1Click (built 2026-12-01)

The keeper sends two things on to Solana: a released raise (`box:<id>`, to USDC in the vault) and a
Solana bidder's refund or late credit (`out:<n>`, queued by the contract when the keeper receives it).
Each forward is recorded on the launchpad (`note_forward` / `finish_forward`, `src/solana_fwd.rs`) and
the keeper registers the 1Click deposit address on wNEAR in the same transaction as the transfer, so a
registered address proves the wNEAR went and a re-run never sends twice.

Choices made while building (conservative; owner may change):
- **Refunds arrive as NEAR on Solana** (wNEAR SPL `3ZLek…`), so the bidder gets back the NEAR value
  they put in, minus 1Click's ~0.059 NEAR. Not SOL or USDC.
- **Payouts under 0.1 NEAR are held** for the owner rather than sent; the fee would eat them.
- **1Click runs on mainnet only.** On testnet the raise uses `SOL_STUB_QUOTE_UNITS` and payouts wait.
- **The Solana keeper's NEAR account needs a full-access key** (it attaches the storage deposit and
  1 yocto for `ft_transfer`). It should be a dedicated account holding nothing but funds in transit.
- A 1Click refund (REFUNDED / FAILED) returns wNEAR to that account and stops for the owner.

## When a step fails (must be decided before phase 2 ships)

| Fails at | Proposal |
|---|---|
| Release (step 4) | Funds never left NEAR. Retry; after 24 h the owner may fail the box, and every bid refunds as in a failed box today. |
| Mint or pool (5–6) | USDC sits in the keeper vault. The keeper retries. If it cannot finish, the owner sends the USDC back through 1Click and the box refunds pro rata. This is the trust window that S2 accepts. |
| Deliver (7) | Coins sit in the vault. Retry per winner; `confirm_solana` lists who was paid, and the app shows anyone unpaid. |

The raise cap per Solana box (1 SOL, S8) limits what the trust window can lose.

## $PLUNK rewards

**Where the money comes from (S5).** The keeper claims the fees on $PLUNK's locked Meteora
position daily (USDC), converts them to NEAR through 1Click, and deposits them into a rewards ledger
on the NEAR launchpad.

**Who earns.** The keeper snapshots $PLUNK SPL balances several times per epoch at unannounced
times and credits each holder their **lowest** snapshot, matching the NEAR coin's lowest-balance
rule so buying just before a snapshot does not pay. Excluded: the pool, the keeper vault and any
Plunk-owned account. The keeper posts each epoch's allocation to NEAR as a Merkle root; the full
list is published so anyone can check it.

**How a holder is paid (S6).**
- **Native NEAR on NEAR.** The holder signs a message with their Solana wallet naming a NEAR
  account. The NEAR contract checks the ed25519 signature on chain and pays that account. One
  signature per claim, so the link can't be forged by Plunk (`env::ed25519_verify`, checked).
- **NEAR on Solana.** The holder signs a claim with their Solana wallet; the keeper submits it to
  NEAR as a relayer, and 1Click delivers wNEAR (SPL `3ZLek…9wBG`) to their Solana address.
  Each transfer costs about 0.059 NEAR, so the app sets a minimum claim and shows the cost.

Relaying and conversion costs are taken from the payout and shown before the holder signs.

## What changes, by area

| Area | Change |
|---|---|
| Launchpad contract | `chain` on box; `Owner` enum; release to bridge-out; `confirm_solana`; Solana refunds; rewards ledger with Merkle claims and ed25519 check; raise cap for Solana boxes. |
| Coin contract | None. NEAR boxes keep it. |
| Keeper | Solana jobs: mint, pool, lock, deliver, refund, fee claim, balance snapshots, Merkle roots, claim relaying. New Solana key in GitHub secrets (D4 policy). |
| App | Chain picker on Make; Solana wallet connect for bids and claims; Solana box page reads Meteora for price and links out to trade; $PLUNK rewards page with both payout options. |
| Dependencies | Keeper: `@solana/web3.js`, `@solana/spl-token`, `@meteora-ag/cp-amm-sdk` (approved 2026-11-11), plus Metaplex metadata (needs approval). App: a Solana wallet adapter (needs approval). |

## Phases and done_when

| Phase | Scope | done_when |
|---|---|---|
| 1 | Contract: `chain`, `Owner`, release, `confirm_solana`, Solana refunds, cap | Sandbox test: a Solana box clears, releases to bridge-out, confirms, and refunds an unfilled Solana bidder; NEAR boxes' tests unchanged and green. |
| 2 | Keeper: mint, pool, lock, deliver | On Solana devnet, a scripted box run ends with a locked pool and every winner paid (1Click legs stubbed, D6). |
| 3 | App: chain picker, Solana bids and claims, Solana box page | A Solana-wallet-only user bids and receives coins on devnet through the app. 1Click stood in (owner, 2026-12-02, as D6): `app/e2e/solana-bid.spec.ts` on plunk.testnet + devnet, `./verify.sh sol-3`. The real 1Click leg is checked in phase 5. |
| 4 | $PLUNK rewards: fee claim, snapshots, ledger, both payouts | Sandbox test: two holders, one paid on NEAR via signature, one relayed to Solana; a holder who bought after the first snapshot earns only from the next epoch. `./verify.sh sol-4` (ledger and payouts: `contracts/integration/tests/rewards.rs`; lowest-balance rule and Merkle tree: `keeper/rewards.test.ts`). |
| 5 | Mainnet dry run | One tiny Solana box on mainnet, owner-signed, end to end. |

## Open questions (owner)

1. The size of Plunk's platform share of Solana coins' trading fees (S7).
2. How the 1 SOL cap is enforced while bids are held in NEAR: proposal is to convert at the
   1Click quote when the bid lands and refuse bids that would push the box over.
