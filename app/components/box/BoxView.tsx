'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ActivityChart } from '@/components/box/ActivityChart';
import { Identity } from '@/components/box/Identity';
import { Stage } from '@/components/box/Stage';
import { TaxCard } from '@/components/box/TaxCard';
import { Tabs } from '@/components/box/Tabs';
import { launchpadId } from '@/config';
import { meterSegments } from '@/lib/board';
import { useActivity } from '@/hooks/useActivity';
import { useBox } from '@/hooks/useBox';
import { useConfig } from '@/hooks/useConfig';
import { useReserves } from '@/hooks/useReserves';
import { MarketRow } from '@/components/terminal/MarketRow';
import { PriceChart } from '@/components/terminal/PriceChart';
import { TradesFeed } from '@/components/terminal/TradesFeed';
import { fmt, formatNear, toNumber } from '@/lib/format';
import { type BoxState, type LaunchBox, stateOf } from '@/lib/launchpad';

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

/** Every box on the site today is an old NEAR test box: readable, but closed to bids, claims and trades. */
function OldTestBox() {
  return (
    <div className="oldbox" role="note">
      <b>Old test box</b>
      <p>This box ran on NEAR testnet. Bidding, claims and trading are closed. New boxes launch on Solana.</p>
    </div>
  );
}

function Rules() {
  return (
    <section className="card pad">
      <div className="h3"><span>How a box works</span></div>
      <div className="rules">
        <div><span>01</span>Plunk NEAR in. Market bids take the clearing price; a max price seals your bid.</div>
        <div><span>02</span>At close, sealed bids unlock on their own and everyone clears at one price.</div>
        <div><span>03</span>The coin is minted, 99% of the raise becomes locked liquidity, and the dev&apos;s early sells are taxed to holders.</div>
      </div>
    </section>
  );
}

export function BoxView({ id }: { id: number }) {
  const { box, nowNs, error } = useBox(id);
  const samples = useActivity(box);
  const { config } = useConfig();
  const open = box?.phase === 'Open';
  const pool = useReserves(open ? config?.exchange : undefined, box?.opening?.pool_id ?? null);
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
  if (cinema && state === 'open') return <Stage box={box} state={state} nowNs={nowNs} cinema startT={cinema.t} onExit={() => setCinema(null)} />;

  const chartNote = state === 'failed' ? 'No pool was created.' : 'Totals only. Prices do not exist until the box clears.';
  const ticker = box.meta.ticker.toUpperCase();
  return (
    <>
      <Stage box={box} state={state} nowNs={nowNs} />
      <div className="page gutter in">
        <main className="main">
          <Identity box={box} state={state} nowNs={nowNs} />
          {state === 'open' ? (
            <>
              <MarketRow box={box} reserves={pool.reserves} feeBps={pool.feeBps} />
              <PriceChart boxId={box.id} ticks={pool.ticks} ticker={ticker} poolLabel={`Rhea pool #${box.opening?.pool_id ?? '—'} · ${box.coin_id} / ${config?.wnear ?? 'wNEAR'}`} />
              <TradesFeed box={box} ticks={pool.ticks} />
            </>
          ) : (
            <ActivityChart samples={samples} bidders={box.bidder_count} bids={box.bid_count} note={chartNote} />
          )}
          <Tabs box={box} />
        </main>
        <aside className="side">
          <section className="card pad bidcard">
            <Progress box={box} state={state} />
            <OldTestBox />
            {error && <p className="err">Refresh failed: {error}</p>}
          </section>
          {state === 'open' && <TaxCard box={box} nowNs={nowNs} />}
          <Rules />
        </aside>
      </div>
    </>
  );
}
