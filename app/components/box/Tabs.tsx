'use client';

import { launchpadId } from '@/config';
import { pct } from '@/lib/fees';
import type { LaunchBox } from '@/lib/launchpad';

function Details({ box }: { box: LaunchBox }) {
  const s = box.split;
  return (
    <div className="kv">
      <div><small>Coin contract</small><b>{box.coin_id}</b></div>
      <div><small>Launchpad</small><b>{launchpadId}</b></div>
      <div><small>Dev</small><b>{box.dev}</b></div>
      <div><small>Clearing</small><b>uniform price, pro-rata at the margin</b></div>
      <div><small>Raise fee</small><b>1% of accepted NEAR</b></div>
      <div><small>Trade fee</small><b>{pct(box.fee_bps)} gross · Rhea 20 / protocol 5 / dev 75</b></div>
      <div><small>Dev share split</small><b>dev {pct(s.dev)} · holders {pct(s.holders)} · burn {pct(s.buyback_burn)} · keep {pct(s.buyback_keep)}</b></div>
      <div><small>Dev sell tax</small><b>90% → 0% over {Math.round(box.tax_window_secs / 3600)}h, paid to holders</b></div>
      <div><small>Liquidity</small><b>100% of LP held by {launchpadId}, never withdrawn</b></div>
      <div><small>Sealed bids</small><b>drand quicknet timelock, auto-reveal at close</b></div>
      {box.opening?.pool_id !== null && box.opening?.pool_id !== undefined && <div><small>Pool</small><b>Rhea #{box.opening.pool_id}</b></div>}
    </div>
  );
}

/** The rules this old NEAR test box ran under. Bids and claims are closed, so there is no "your bids" tab. */
export function Tabs({ box }: { box: LaunchBox }) {
  return (
    <section className="card">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected>Details</button>
      </div>
      <div className="tabpanel">
        <Details box={box} />
      </div>
    </section>
  );
}
