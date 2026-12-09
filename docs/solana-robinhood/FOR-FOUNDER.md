# Plunk on Solana and Robinhood Chain: questions for you

This is a plan for the website and the launch alerts. Nothing is built yet. We need your answers first, so we do not build the wrong thing.

How to answer: reply with the number and your choice, for example "1: A, 2: A, 3: B". Each question has our suggestion marked **Suggested**. If you agree with all of them, reply "all suggested".

The page-by-page detail with file names is in [FRONTEND-PLAN.md](./FRONTEND-PLAN.md).

---

## Questions for you (the founder)

**1. What do we do with PR #8?**
It was built for the old plan, where the auction runs on NEAR and only the coin is on Solana. Your new plan runs the auction on Solana, so its bid screen, rewards page and chain picker no longer fit.
- A. **Suggested.** Keep #8 for the contract work. We redo its website parts after the new Solana auction exists.
- B. Close it and start over. The contract work in #8 is lost or has to be reopened as new PRs.

**2. Who owns the X and Telegram accounts?**
Someone emailed offering to run them and bring in meme traders. These accounts announce boxes that handle real money.
- A. **Suggested.** You create and own both. The helper can write posts, but you approve each one. They get no login.
- B. The helper runs them with full login. Faster, but one outsider controls the only channel that tells people a box is open.
- C. No outside help for now.

Also: do you want to reply to that person, or should we?

**3. Do people see Robinhood Chain on the website from day one?**
Its contracts come in phase 3. Its fees are not confirmed yet. Some sources say it is limited to certain countries.
- A. **Suggested.** We build the screens but keep them switched off until phase 3. Solana only until then.
- B. Show it now. Risk: we show fees we cannot confirm, to people who may not be able to use it.

**4. Who contacts Robinhood?**
Your plan says to confirm with Robinhood before marketing there, and we need their written OK to ever say "Robinhood x Plunk". Until then we only say "launch on Robinhood Chain".
- A. **Suggested.** You or your team contact them. We wait for their answer before any Robinhood Chain marketing.
- B. We skip it and never use their name in marketing.

**5. What happens to the old NEAR boxes?**
Your plan keeps the NEAR test version up as a demo.
- A. **Suggested.** The website still shows old NEAR boxes, read only, with a label "old test box". No new NEAR boxes.
- B. Remove them from the website completely.

**6. When does $PLUNK show up on the website?**
- A. **Suggested.** Not at all until phase 6, when you launch it on Solana. No $PLUNK page before then.
- B. A "coming soon" page earlier.

**7. Who picks the home chain for a coin on both chains?**
The home chain is where the auction runs.
- A. **Suggested.** The creator picks it when launching. We show what "both chains" costs them before they confirm.
- B. Plunk picks it.

**8. Can a creator set when a box starts?**
If yes, we can announce "opens at 18:00" early, so people are ready. If no, people get an alert only when the box opens, and have 2 to 10 minutes.
- A. **Suggested.** Ask your engineer first. We plan nothing around it until they say yes.
- B. No start times. Alerts fire at opening.

**9. Which currency do bidders see?**
- A. **Suggested.** One line, "You pay", in the chain's own coin (SOL on Solana). No dollar amounts anywhere, because they go out of date.
- B. Show dollars too. Needs live prices on every screen and cannot go on pictures or the film.

**10. The opening film and share pictures say NEAR. When do we redo them?**
- A. **Suggested.** After the Solana screens exist, so they show the real thing.
- B. Now, using mock-up screens.

**11. The film's music.**
The track was probably downloaded from Pixabay and its licence is not checked.
- A. **Suggested.** We check the licence before it is posted anywhere, or swap the track.
- B. Post without music.

---

## Questions for your engineer (and their Claude Code)

**E1.** Is PR #8 going to change to the new "auction on Solana" model, or will there be a new PR? Our website work builds on whichever lands.

**E2.** The spec says a Solana wallet add-on library "needs approval". May we use the standard Solana wallet adapter on the website? Which Ethereum wallet library do you want in phase 3?

**E3.** Can a creator set a box start time? (Same as your question 8.)

**E4.** Alerts need a list of boxes (coin, chain, closing time) that the website, push messages and the X and Telegram bot all read. Does that list exist, or do we agree on it together? Who builds and hosts the bot?

**E5.** What does a bidder see when paying in ETH on a Solana box? Is the quote shown before they confirm?

**E6.** How does the website hide chains a visitor cannot use by country?

**E7.** Until mainnet, should the website run on devnet and testnet only? We would label every box a test box.

---

## What changes, in plain words

| Page | What changes | What stays |
|---|---|---|
| Home | Amounts in SOL. A small chain label on each box. A new "Boxes open now" strip with live countdowns and a "Get alerts" button. | The board, flip tiles, 3D Peek, coins |
| Box page | Bid and claim in SOL. One "You pay" line. Winners and refunds claim from the Solana program. | The Stage, replay, one-price receipt |
| Coin page | Swap becomes a link out to Meteora. Holders are paid in the currency the creator picked and claim from their own wallet. | Chart, trades list |
| Launch | Choose Solana, Robinhood Chain, or Both. Raise cap 5 SOL. Holder share and payout currency. | Live preview row, coin art |
| You | Your account is a Solana address. Ethereum added in phase 3. | Coin stacks, flip tiles |
| Rules | Rewritten in plain words, with a dated "what we do not know yet" list. | The one-price demo |
| Share pictures | Chain label, SOL amounts, drawn live so they never go out of date. | The design |
| Opening film | Re-recorded with Solana screens. | The edit |
| Robinhood Chain screens, Ethereum wallet | **Held until phase 3** | |

## Launch alerts

One list of boxes that we own feeds the website strip, push messages, X and Telegram. Three messages per box, never more:
- **OPEN:** coin, chain, minutes left, link to the box.
- **60 SECONDS LEFT:** a last call.
- **CLEARED:** the one price, number of bidders, link to the replay.

Before mainnet, every post says it is a test box. No Robinhood Chain posts until phase 3. No mainnet date.

## Order of work (one PR, from main)
1. Remove NEAR. 2. Add Solana wallet and SOL amounts. 3. Add the chain choice with Robinhood Chain off. 4. Add the alerts strip. 5. Redo the film. 6. At phase 3, turn on Ethereum and Robinhood Chain.

## Rules we hold
- Say "launch on Robinhood Chain". Never "Robinhood x Plunk" without their written OK.
- No Robinhood Chain fee split shown until phase 3.
- No "safe", "audited" or "verified".
- No dollar figures or live numbers on pictures or the film.

Facts come from the repo on 9 December 2026 and the six plan screenshots. Robinhood Chain volume, country limits and Uniswap fee terms are not verified. This PR contains documents only.
