'use client';

import { networkId } from '@/config';
import type { SolWallet } from '@/hooks/useSolana';
import { formatCoinsM } from '@/lib/format';
import type { LaunchBox } from '@/lib/launchpad';
import { deliveriesFor, type SolBidView, type SolBox } from '@/lib/solana';

type SolLiveProps = { box: LaunchBox; sol: SolBox; rows: SolBidView[]; sw: SolWallet };

const cluster = networkId === 'mainnet' ? '' : '?cluster=devnet';
const solscan = (kind: 'token' | 'account', id: string) => `https://solscan.io/${kind}/${id}${cluster}`;

const STEP: Record<SolBox['status'], string> = {
  Bidding: 'Clearing on NEAR.',
  Released: 'The raise is on its way to Solana; the keeper is making the coin and its pool.',
  Live: 'Live on Solana. The pool is locked for good.',
  Returned: 'The Solana side could not be finished; bids are refunded from what came back.',
};

/** A Solana box after close: where the coin and pool are, and what the connected wallet has been sent. */
export function SolLive({ box, sol, rows, sw }: SolLiveProps) {
  const ticker = box.meta.ticker.toUpperCase();
  const mine = sw.account ? deliveriesFor(rows, sw.account.address) : null;
  return (
    <section className="card pad">
      <div className="h3"><span>${ticker} on Solana</span></div>
      <p className="fine" data-testid="sol-status">{STEP[sol.status]}</p>
      <div className="est">
        {sol.mint && <div><span>Coin</span><a className="link mono" href={solscan('token', sol.mint)} target="_blank" rel="noreferrer">{sol.mint.slice(0, 6)}…</a></div>}
        {sol.pool && <div><span>Meteora pool</span><a className="link mono" href={solscan('account', sol.pool)} target="_blank" rel="noreferrer">{sol.pool.slice(0, 6)}…</a></div>}
        {mine && mine.won > 0n && (
          <div><span>Your coins</span><b data-testid="sol-mine">{formatCoinsM(mine.sent)}M of {formatCoinsM(mine.won)}M sent</b></div>
        )}
      </div>
      {!sw.account && sw.wallets.map((w) => (
        <button key={w.name} className="cta ghost" type="button" onClick={() => void sw.connect(w)}>Connect {w.name} to see your coins</button>
      ))}
    </section>
  );
}
