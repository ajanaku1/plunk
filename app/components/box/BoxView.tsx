'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ActivityChart } from '@/components/box/ActivityChart';
import { BidPanel } from '@/components/box/BidPanel';
import { ClaimsPanel, claimable } from '@/components/box/ClaimsPanel';
import { DevPanel } from '@/components/box/DevPanel';
import { Identity } from '@/components/box/Identity';
import { Stage } from '@/components/box/Stage';
import { TaxCard } from '@/components/box/TaxCard';
import { OpeningPanel } from '@/components/box/OpeningPanel';
import { RevealPanel } from '@/components/box/RevealPanel';
import { SolBidPanel } from '@/components/box/SolBidPanel';
import { SolLive } from '@/components/box/SolLive';
import { Tabs } from '@/components/box/Tabs';
import { launchpadId } from '@/config';
import { meterSegments } from '@/lib/board';
import { useActivity } from '@/hooks/useActivity';
import { useBox } from '@/hooks/useBox';
import { useConfig } from '@/hooks/useConfig';
import { useReserves } from '@/hooks/useReserves';
import { useSolBox, useSolWallet } from '@/hooks/useSolana';
import { MarketRow } from '@/components/terminal/MarketRow';
import { PriceChart } from '@/components/terminal/PriceChart';
import { Rewards } from '@/components/terminal/Rewards';
import { SwapPanel } from '@/components/terminal/SwapPanel';
import { TradesFeed } from '@/components/terminal/TradesFeed';
import { messageOf } from '@/lib/errors';
import { txLink } from '@/lib/txlink';
import { fmt, formatCoinsM, formatNear, toNumber } from '@/lib/format';
import { tgas } from '@/lib/gas';
import { useStorageMin } from '@/hooks/useStorageMin';
import { type Bid, type BoxState, type LaunchBox, stateOf } from '@/lib/launchpad';
import { type Action, useNear } from '@/providers/near-provider';
import { useToast } from '@/providers/toast';

/** An Open claim carries the coin's registration cost in case the recipient is not registered yet. */
function claimActions(box: LaunchBox, bids: Bid[], state: BoxState, coinMin: string): Action[] {
  return bids
    .filter((b) => claimable(b, state))
    .map((b) => ({ method: 'claim_bid', args: { box_id: box.id, bid_id: b.id }, deposit: state === 'open' ? coinMin : '0', gas: tgas(100) }));
}

function Progress({ box, state }: { box: LaunchBox; state: BoxState }) {
  const total = toNumber(box.total_in);
  const min = toNumber(box.min_raise);
  const { lit, marker } = meterSegments(total, min);
  const label = total >= min ? `${fmt(total / min, 1)}× minimum` : `${fmt((total / min) * 100, 0)}% of minimum`;
  return (
    <div className="prog">
      <div className="row"><span>{state === 'open' ? 'Final raise' : 'Raise progress'}</span><b>{label}</b></div>
      <div className="bd-meter room" role="img" aria-label={label}>
        {Array.from({ length: 22 }, (_, k) => <i key={k} className={`${k < lit ? 'on' : ''}${k === marker ? ' min' : ''}`} />)}
      </div>
      <div className="row"><span>In: <b>{formatNear(box.total_in, 1)} Ⓝ</b></span><span>Min: <b>{formatNear(box.min_raise, 1)} Ⓝ</b></span></div>
    </div>
  );
}

function Rules() {
  return (
    <section className="card pad">
      <div className="h3"><span>How a box works</span></div>
      <div className="rules">
        <div><span>01</span>Plunk NEAR in. Market bids take the clearing price; a max price goes in as a hash commitment.</div>
        <div><span>02</span>At close, committed prices are revealed and checked against their hashes, and everyone clears at one price.</div>
        <div><span>03</span>The coin is minted, 99% of the raise becomes locked liquidity, and the dev&apos;s early sells are taxed to holders.</div>
      </div>
    </section>
  );
}

export function BoxView({ id }: { id: number }) {
  const { box, bids, nowNs, error, refresh } = useBox(id);
  const samples = useActivity(box);
  const { config } = useConfig();
  const coinMin = useStorageMin(box?.coin_id);
  const open = box?.phase === 'Open';
  const pool = useReserves(open ? config?.exchange : undefined, box?.opening?.pool_id ?? null);
  // re-read the Solana side every 10 s: the keeper's steps don't change the NEAR box
  const { sol, rows } = useSolBox(id, `${box?.phase}:${Math.floor(nowNs / 1e10)}`);
  const sw = useSolWallet();
  const { batch, accountId, lastTx } = useNear();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [cinema, setCinema] = useState<{ t: number } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('cinema') === '1') setCinema({ t: Math.max(0, Number(q.get('t')) || 0) });
  }, []);

  if (box === undefined) {
    return error ? (
      <div className="notice">Could not load box #{id}: {error}</div>
    ) : (
      <div className="page gutter in"><div className="main"><div className="skeleton" style={{ minHeight: 160 }} /><div className="skeleton" style={{ minHeight: 320 }} /></div><div className="side"><div className="skeleton" style={{ minHeight: 360 }} /></div></div>
    );
  }
  if (box === null) {
    return (
      <div className="notice">
        <p style={{ margin: '0 0 8px', color: 'var(--fg)', fontWeight: 600 }}>No box #{id} on {launchpadId}.</p>
        <p style={{ margin: 0 }}>Boxes are numbered from 0 in the order they were made. <Link className="link" href="/">See every box</Link> or <Link className="link" href="/make">make one</Link>.</p>
      </div>
    );
  }
  const state = stateOf(box, nowNs);
  // a Solana box trades on Meteora and pays winners through the keeper: none of the Rhea panels apply
  const nearOpen = state === 'open' && sol === null;
  if (cinema && state === 'open') return <Stage box={box} state={state} nowNs={nowNs} cinema startT={cinema.t} onExit={() => setCinema(null)} />;

  const claim = async (only?: Bid) => {
    const actions = claimActions(box, only ? [only] : bids, state, coinMin);
    if (!actions.length) return;
    setBusy(true);
    setClaimError('');
    try {
      await batch({ contractId: launchpadId, actions });
      notify(state === 'open' ? `Claimed. $${box.meta.ticker.toUpperCase()} and any refund are in your wallet.` : 'Refund claimed.', txLink(lastTx()));
      await refresh();
    } catch (e) {
      setClaimError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const chartNote = state === 'failed' ? 'No pool was created.' : 'Totals only. Prices do not exist until the box clears.';
  const ticker = box.meta.ticker.toUpperCase();
  // what you received, only for a bidder in an open box (the dev's fill goes to escrow)
  const got = accountId && accountId !== box.dev ? bids.reduce((a, b) => a + BigInt(b.tokens), 0n) : 0n;
  const mine = state === 'open' && got > 0n ? `${formatCoinsM(got)}M` : undefined;
  // a bidder whose every bid was turned away (max price under the final price): coins 0, money back
  const missed = state === 'open' && !!accountId && accountId !== box.dev && bids.length > 0 && got === 0n && bids.some((b) => BigInt(b.refund) > 0n);
  return (
    <>
      <Stage box={box} state={state} nowNs={nowNs} onStep={refresh} mine={mine} missed={missed} />
      <div className="page gutter in">
        <main className="main">
          <Identity box={box} state={state} nowNs={nowNs} />
          {nearOpen ? (
            <>
              <MarketRow box={box} reserves={pool.reserves} feeBps={pool.feeBps} />
              <PriceChart boxId={box.id} ticks={pool.ticks} ticker={ticker} poolLabel={`Rhea pool #${box.opening?.pool_id ?? '—'} · ${box.coin_id} / ${config?.wnear ?? 'wNEAR'}`} />
              <TradesFeed box={box} ticks={pool.ticks} />
            </>
          ) : (
            <ActivityChart samples={samples} bidders={box.bidder_count} bids={box.bid_count} note={chartNote} />
          )}
          <Tabs box={box} state={state} bids={bids} onClaim={(b) => void claim(b)} busy={busy} />
        </main>
        <aside className="side">
          {sol && state !== 'bidding' && <SolLive box={box} sol={sol} rows={rows} sw={sw} />}
          {nearOpen && config && (
            <section className="card pad swapcard">
              <SwapPanel box={box} config={config} reserves={pool.reserves} onTraded={refresh} />
            </section>
          )}
          <section className="card pad bidcard">
            <Progress box={box} state={state} />
            <div style={{ marginTop: 14 }}>
              {state === 'bidding' && sol && <SolBidPanel box={box} nowNs={nowNs} sw={sw} />}
              {state === 'bidding' && sol === null && <BidPanel box={box} nowNs={nowNs} onPlaced={refresh} />}
              {state === 'reveal' && <RevealPanel box={box} onRevealed={refresh} />}
              {state === 'opening' && <OpeningPanel box={box} onStep={refresh} />}
              {(nearOpen || (state === 'failed' && sol === null)) && <ClaimsPanel box={box} state={state} bids={bids} onClaimAll={() => void claim()} busy={busy} />}
              {claimError && <p className="err">{claimError}</p>}
              {error && <p className="err">Refresh failed: {error}</p>}
            </div>
          </section>
          {nearOpen && <Rewards box={box} refreshKey={box.last_harvest_epoch} />}
          {nearOpen && accountId === box.dev && <DevPanel box={box} nowNs={nowNs} onChange={refresh} />}
          {nearOpen && <TaxCard box={box} nowNs={nowNs} />}
          <Rules />
        </aside>
      </div>
    </>
  );
}
