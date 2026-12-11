'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Coin, CoinStack } from '@/components/board/Coin';
import { Tiles } from '@/components/board/Flap';
import { BoardRows } from '@/components/home/BoardRows';
import { explorerAccount } from '@/config';
import { type Profile as ProfileData, useProfile } from '@/hooks/useProfile';
import { priceText, STATE_LABEL, stackCount } from '@/lib/board';
import { formatCoinsM, formatNear, pricePerMillion } from '@/lib/format';
import { kindLabel } from '@/lib/launchpad';
import { pricePerM } from '@/lib/pool';
import { type BidRow, type Holding, holdingValue, supplyBps } from '@/lib/profile';
import { useToast } from '@/providers/toast';

const TABS = ['holdings', 'launches', 'bids'] as const;
type Tab = (typeof TABS)[number];

function ProfileHead({ account, p }: { account: string; p: ProfileData }) {
  const { notify } = useToast();
  const copy = () => navigator.clipboard?.writeText(account).then(() => notify('Account id copied.')).catch(() => notify(account));
  const t = p.totals;
  return (
    <section className="card pad">
      <div className="ident">
        <div className="avatar">{account.slice(0, 2).toUpperCase()}</div>
        <div>
          <h1 style={{ wordBreak: 'break-all' }}>{account}</h1>
          {p.loaded && p.holdings.length > 0 && (
            <div className="pf-coins" aria-label={`${p.holdings.length} coins held`}>
              {p.holdings.slice(0, 7).map((h) => <Link key={h.box.id} href={`/box/${h.box.id}`} title={h.box.meta.name} aria-label={`${h.box.meta.name} box`}><Coin image={h.box.meta.image} ticker={h.box.meta.ticker.toUpperCase()} size={34} /></Link>)}
            </div>
          )}
          <div className="chips">
            <span className="chip"><button type="button" onClick={copy} style={{ all: 'unset', cursor: 'pointer' }}>Copy id</button></span>
            <span className="chip"><a href={explorerAccount(account)} target="_blank" rel="noreferrer">Explorer ↗</a></span>
          </div>
        </div>
        <div className="big">
          <div className="n">{p.loaded ? <Tiles text={formatNear(t.portfolio, 2)} label={`${formatNear(t.portfolio, 2)} NEAR`} /> : '…'}</div>
          <div className="d">portfolio at spot</div>
        </div>
      </div>
      <div className="pills">
        <div className="pill"><small>Coins held</small><b>{p.loaded ? t.coinsHeld : '…'}</b></div>
        <div className="pill"><small>Launched</small><b>{p.loaded ? t.launched : '…'}</b></div>
        <div className="pill"><small>Unclaimed rewards</small><b>{p.loaded ? `${formatNear(t.rewardsNear, 4)} Ⓝ` : '…'}</b></div>
        <div className="pill"><small>Unclaimed bids</small><b>{p.loaded ? t.pendingClaims : '…'}</b></div>
      </div>
    </section>
  );
}

function HoldingRow({ h }: { h: Holding }) {
  const ticker = h.box.meta.ticker.toUpperCase();
  return (
    <tr>
      <td>
        <Link className="pf-hold" href={`/box/${h.box.id}`}>
          <CoinStack image={h.box.meta.image} ticker={ticker} discs={stackCount(supplyBps(h.balance) / 10_000)} size={34} />
          <span>{h.box.meta.name} <small>${ticker}</small></span>
        </Link>
      </td>
      <td className="r">{formatCoinsM(h.balance)}M <small style={{ color: 'var(--muted)' }}>{(supplyBps(h.balance) / 100).toFixed(2)}%</small></td>
      <td className="r">{h.reserves ? priceText(pricePerM(h.reserves)) : '—'}</td>
      <td className="r">{formatNear(holdingValue(h.balance, h.reserves), 3)} Ⓝ</td>
      <td className="r">{formatNear(h.rewards.near, 4)} Ⓝ{BigInt(h.rewards.coin) > 0n && ` + ${formatCoinsM(h.rewards.coin)}M`}</td>
    </tr>
  );
}

function Holdings({ p }: { p: ProfileData }) {
  if (p.holdings.length === 0) return <div className="notice">This account holds no Plunk coins.</div>;
  return (
    <div className="tbl-wrap">
      <table>
        <thead><tr><th>Coin</th><th className="r">Balance</th><th className="r">Price Ⓝ/1M</th><th className="r">Value</th><th className="r">Rewards</th></tr></thead>
        <tbody>{p.holdings.map((h) => <HoldingRow key={h.box.id} h={h} />)}</tbody>
      </table>
    </div>
  );
}

/** What a bid turned into: coins at the clearing price, or the dev's own fill which goes to escrow. */
function got({ box, bid, state }: BidRow): string {
  if (state !== 'open') return '—';
  if (bid.bidder === box.dev) return 'dev fill → escrow';
  return `${formatCoinsM(bid.tokens)}M @ ${pricePerMillion(box.opening?.price ?? '0').toFixed(3)}`;
}

function BidsTable({ rows }: { rows: BidRow[] }) {
  if (rows.length === 0) return <div className="notice">No bids yet.</div>;
  return (
    <div className="tbl-wrap">
      <table>
        <thead><tr><th>Box</th><th>Kind</th><th className="r">Budget</th><th className="r">Got</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map(({ box, bid, state, pending }) => (
            <tr key={`${box.id}-${bid.id}`}>
              <td><Link className="link" href={`/box/${box.id}`}>#{box.id} ${box.meta.ticker.toUpperCase()}</Link></td>
              <td><span className={`tag ${kindLabel(bid.kind).toLowerCase().replace('-chain', 'chain')}`}>{kindLabel(bid.kind)}</span></td>
              <td className="r">{formatNear(bid.budget, 2)} Ⓝ</td>
              <td className="r">{got({ box, bid, state, pending })}</td>
              <td>{STATE_LABEL[state]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Profile({ account }: { account: string }) {
  const p = useProfile(account);
  const [tab, setTab] = useState<Tab>('holdings');
  const count: Record<Tab, number> = { holdings: p.holdings.length, launches: p.launches.length, bids: p.bids.length };
  return (
    <div className="gutter in stack" style={{ paddingBlock: 20 }}>
      <ProfileHead account={account} p={p} />
      {p.error && <p className="err">Could not load boxes: {p.error}</p>}
      <section className="card">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}{p.loaded && ` · ${count[t]}`}</button>
          ))}
        </div>
        <div className="tabpanel">
          {!p.loaded && <div className="notice">Loading…</div>}
          {p.loaded && tab === 'holdings' && <Holdings p={p} />}
          {p.loaded && tab === 'bids' && <BidsTable rows={p.bids} />}
          {p.loaded && tab === 'launches' && (
            p.launches.length === 0
              ? <div className="notice">No launches yet.</div>
              : <BoardRows boxes={p.launches} nowNs={p.nowNs} spots={{}} />
          )}
        </div>
      </section>
    </div>
  );
}
