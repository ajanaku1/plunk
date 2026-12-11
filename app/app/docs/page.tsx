import type { Metadata } from 'next';
import { Tiles } from '@/components/board/Flap';
import { RAISE_CAP } from '@/config';

export const metadata: Metadata = { title: 'How Plunk works', description: 'Sealed bids, one clearing price, locked pools, fees and holder rewards.' };

export default function DocsPage() {
  return (
    <article className="docs gutter in">
      <header>
        <h1>How Plunk works</h1>
        <p className="lead">A coin launch is a sealed box. Everyone bids while it is open, it shuts, and it opens at one price for everyone. Nobody can snipe it and nobody can front-run it.</p>
      </header>

      <ol className="dc-steps" aria-label="The three steps">
        <li><Tiles text="01" label="Step 1" className="dc-n" /><b>Bid</b><span>Send a sealed bid while the box is open.</span></li>
        <li><Tiles text="02" label="Step 2" className="dc-n" /><b>The box shuts</b><span>Sealed bids unlock on their own.</span></li>
        <li><Tiles text="03" label="Step 3" className="dc-n" /><b>One price</b><span>Everyone pays the same price.</span></li>
      </ol>

      <div className="dc-facts" aria-label="The numbers">
        <div><Tiles text="2-10" label="2 to 10 minutes" /><small>Minutes a box is open</small></div>
        <div><Tiles text="1" label="one price" /><small>Price everyone pays</small></div>
        <div><Tiles text="12H" label="12 hours" /><small>Between holder payouts</small></div>
        <div><Tiles text="5 SOL" label="5 SOL" /><small>Raise cap per box, first launches</small></div>
      </div>

      <details className="dc-sec" open>
        <summary><span>01</span>The box</summary>
        <p>A creator makes a box with a name, a ticker, an optional picture, a box length of 2 to 10 minutes, a minimum raise and a trading fee. They also pick where the coin lives: Solana for now, and Robinhood Chain or both once Plunk runs there.</p>
        <p>The coin is created with a fixed supply and minting switched off. Its pool is seeded from the raise and the pool&apos;s liquidity is locked for good.</p>
      </details>

      <details className="dc-sec">
        <summary><span>02</span>Bids</summary>
        <ul>
          <li><b>Sealed</b>: every bid is time-locked with drand, so nobody, Plunk included, can read it before the box closes.</li>
          <li><b>From either chain</b>: you can pay in SOL or ETH through 1Click. You see what you pay and what lands before you confirm.</li>
        </ul>
        <p>If the box fails, every bidder gets their bid back in full.</p>
      </details>

      <details className="dc-sec">
        <summary><span>03</span>One price</summary>
        <p>At close the bids open and one clearing price is found. Everyone pays that price. If your limit was below it you are refunded, and if it was above it you pay only the clearing price.</p>
        <p>Winners claim their coins and refunded bidders claim their money from the chain itself. Plunk never holds it.</p>
        <p>If total bids fall short of the minimum raise, the box fails and everyone is refunded in full.</p>
      </details>

      <details className="dc-sec">
        <summary><span>04</span>A coin on both chains</summary>
        <p>A coin can live on Solana and Robinhood Chain. Its auction runs on its home chain. A slice of the raise seeds a second pool on the other chain, and the coin moves between the two pools through LayerZero. The total supply across both chains never changes.</p>
      </details>

      <details className="dc-sec">
        <summary><span>05</span>Fees</summary>
        <ul>
          <li><b>Where fees land</b>: every pool collects its fees in its chain&apos;s main coin, SOL on Solana and ETH on Robinhood Chain.</li>
          <li><b>The split on Solana</b>: Meteora, the exchange, keeps 20% of the fee. Of the rest, Plunk takes 5/80 and the creator&apos;s 75/80 is split three ways.</li>
          <li><b>Dev</b>: paid to the creator.</li>
          <li><b>Holders</b>: optional. The creator decides whether to share fees with holders and which currency they are paid in.</li>
          <li><b>Buyback</b>: buys the coin back from its own pool. The creator chooses how much is burned and how much is kept.</li>
        </ul>
        <p>A creator can only move the split away from themselves, never back.</p>
      </details>

      <details className="dc-sec">
        <summary><span>06</span>Holder rewards</summary>
        <p>When a creator shares fees with holders, holders are paid every 12 hours by their lowest balance in that window, so moving coins in and out earns nothing. The holder share is swapped into the creator&apos;s chosen currency on the coin&apos;s own chain, and holders claim from their own wallet.</p>
      </details>

      <details className="dc-sec">
        <summary><span>07</span>What we do not know yet</summary>
        <ul>
          <li>Robinhood Chain opened on 1 July 2026. Its trading volumes are not verified, so Robinhood Chain launches come after Solana. <small>(9 Dec 2026)</small></li>
          <li>Some sources say Robinhood Chain is limited to certain countries. We are confirming with Robinhood, and the site will only show chains you can use. <small>(9 Dec 2026)</small></li>
          <li>The fee split on Robinhood Chain is confirmed when its contracts are ready. <small>(9 Dec 2026)</small></li>
          <li>The programs and contracts are reviewed by the team against a written checklist. There is no outside audit yet. <small>(9 Dec 2026)</small></li>
          <li>The first mainnet boxes are capped at {RAISE_CAP.solana} on Solana and {RAISE_CAP.robinhood} on Robinhood Chain. <small>(9 Dec 2026)</small></li>
          <li>A coin on both chains relies on LayerZero. Plunk will require at least two independent verifiers for it. <small>(9 Dec 2026)</small></li>
        </ul>
      </details>

      <details className="dc-sec">
        <summary><span>08</span>The old NEAR boxes</summary>
        <p>Plunk first ran on NEAR testnet. Those boxes stay on the site so you can look at them, but bidding, claims and trading on them are closed. No new boxes launch on NEAR.</p>
      </details>
    </article>
  );
}
