# Plunk on Solana and Robinhood Chain: questions for you

This is the plan for the website and the launch alerts. Nothing is built. We need six answers from you first, so we do not build the wrong thing.

**How to answer:** reply with the number and a letter, like "1: A, 2: A". Our suggestion is marked **Suggested**. To accept all of them, reply "all suggested".

File-level detail for engineers: [FRONTEND-PLAN.md](./FRONTEND-PLAN.md).

---

## Six questions for you

**1. What happens to PR #8?**
It was built for the old plan (auction on NEAR, coin on Solana). Your new plan runs the auction on Solana, so its bid screen, rewards page and chain picker no longer fit.
- A. **Suggested.** Keep #8 for the contract work. We redo its website parts after the new Solana auction exists.
- B. Close it and start over. The contract work in #8 is lost or reopened as new PRs.

**2. Who owns the X and Telegram accounts?**
Someone emailed offering to run them and bring in meme traders. These accounts announce boxes that handle real money.
- A. **Suggested.** You create and own both. The helper writes posts, you approve each one. They get no login.
- B. The helper runs them with full login. Faster, but one outsider controls the only channel that says a box is open.
- C. No outside help for now.

Also tell us who replies to that person.

**3. Is Robinhood Chain on the website from day one?**
Its contracts come in phase 3, its fees are not confirmed, and some sources say it is limited to certain countries.
- A. **Suggested.** We build the screens but keep them switched off until phase 3. Solana only until then.
- B. Show it now. Risk: we show fees we cannot confirm, to people who may not be able to use it.

**4. Who contacts Robinhood?**
We need their written OK before we ever write "Robinhood x Plunk". Until then we only say "launch on Robinhood Chain".
- A. **Suggested.** You or your team contact them and we wait for the answer before any Robinhood Chain marketing.
- B. We never use their name in marketing.

**5. What happens to the old NEAR boxes on the website?**
- A. **Suggested.** They stay visible, read only, with an "old test box" label. No new NEAR boxes.
- B. Remove them from the website.

**6. What do bidders see as the price?**
- A. **Suggested.** One line, "You pay", in the chain's own coin (SOL on Solana). No dollar amounts, because they go out of date.
- B. Dollars as well. This needs live prices on every screen and cannot appear on pictures or the film.

---

## What we will do unless you say otherwise
- **$PLUNK:** no page on the website until phase 6, when you launch it on Solana.
- **Home chain:** for a coin on both chains, the creator picks where the auction runs. We show what "both" costs them before they confirm.
- **Film and share pictures:** redone after the Solana screens exist, so they show the real thing.
- **Film music:** the track looks like a Pixabay download. We check its licence before it is posted, or swap it.
- **Start times:** not planned. See E3.

---

## Questions for your engineer (and their Claude Code)

**E1.** Will PR #8 move to the new "auction on Solana" model, or will there be a new PR? Our website work builds on whichever lands.

**E2.** The spec says a Solana wallet library "needs approval". May we use the standard Solana wallet adapter? Which Ethereum wallet library do you want for phase 3?

**E3.** Can a creator set when a box starts? If yes, we can announce "opens at 18:00" early. If no, alerts fire at opening and people have 2 to 10 minutes.

**E4.** Alerts need one list of boxes (coin, chain, closing time) that the website, push messages and the X and Telegram bot all read. Does it exist, or do we agree it together? Who builds and hosts the bot?

**E5.** What does a bidder see when paying in ETH on a Solana box? Do they see the quote before confirming?

**E6.** How does the website hide chains a visitor cannot use? Until mainnet, should it run on devnet and testnet only, with every box labelled a test box?


---

## What changes, page by page

| Page | Changes | Stays |
|---|---|---|
| Home | SOL amounts. Chain label on each box. New "Boxes open now" strip with countdowns and a "Get alerts" button. | Board, flip tiles, 3D Peek, coins |
| Box page | Bid and claim in SOL. One "You pay" line. Winners and refunds claim from the Solana program. | The Stage, replay, one-price receipt |
| Coin page | Swap becomes a link out to Meteora. Holders get paid in the creator's chosen currency and claim from their own wallet. | Chart, trades list |
| Launch | Choose Solana, Robinhood Chain or Both. Raise cap 5 SOL. Holder share and payout currency. | Live preview row, coin art |
| You | Account is a Solana address. Ethereum added in phase 3. | Coin stacks, flip tiles |
| Rules | Rewritten in plain words, plus a dated "what we do not know yet" list. | One-price demo |
| Share pictures | Chain label, SOL amounts, drawn live so they never go stale. | The design |
| Opening film | Re-recorded with Solana screens. | The edit |
| Robinhood Chain screens, Ethereum wallet | **Held until phase 3** | |

## Launch alerts
One list of boxes that we own feeds the website strip, push messages, X and Telegram. Three messages per box, never more:
- **OPEN:** coin, chain, minutes left, link to the box.
- **60 SECONDS LEFT:** a last call.
- **CLEARED:** the one price, number of bidders, replay link.

Before mainnet every post says it is a test box. No Robinhood Chain posts until phase 3. No mainnet date.

## Order of work (one PR, from main)
1. Remove NEAR. 2. Add Solana wallet and SOL amounts. 3. Add the chain choice with Robinhood Chain off. 4. Add the alerts strip. 5. Redo the film. 6. At phase 3, turn on Ethereum and Robinhood Chain.

## Rules we hold
Say "launch on Robinhood Chain", never "Robinhood x Plunk" without written OK. No Robinhood Chain fee split shown before phase 3. No "safe", "audited" or "verified". No dollar figures on pictures or the film.

Facts come from the repo on 9 December 2026 and the six plan screenshots. Robinhood Chain volume, country limits and Uniswap fee terms are not verified. This PR is documents only.
