'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Coin } from '@/components/board/Coin';
import { ALERT_LINKS } from '@/config';
import { countdown, liveList, type OpenBox, phaseOf } from '@/lib/openboxes';

const POLL_MS = 10_000;
const CHAIN: Record<OpenBox['chain'], string> = { solana: 'Solana', robinhood: 'Robinhood Chain' };

function useOpenBoxes(): OpenBox[] {
  const [boxes, setBoxes] = useState<OpenBox[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch('/api/boxes/open', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<{ boxes: OpenBox[] }>) : { boxes: [] }))
        .then((d) => live && setBoxes(d.boxes))
        .catch(() => undefined);
    void load();
    const t = setInterval(() => void load(), POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return boxes;
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** "Boxes open now": every open or announced box with a live countdown, and where to get alerts. Hidden when none. */
export function OpenNow() {
  const now = useNow();
  const list = liveList(useOpenBoxes(), now);
  if (list.length === 0) return null;
  const alerts = Object.entries(ALERT_LINKS).filter(([, href]) => href);
  return (
    <section className="gutter opennow" aria-label="Boxes open now">
      <div className="in">
      <div className="h3">
        <span>Boxes open now</span>
        {alerts.length > 0 && <span className="opennow-alerts">Get alerts: {alerts.map(([k, href]) => <a key={k} className="link" href={href} target="_blank" rel="noreferrer">{k === 'x' ? 'X' : 'Telegram'}</a>)}</span>}
      </div>
      <ul>
        {list.map((b) => {
          const soon = phaseOf(b, now) === 'soon';
          return (
            <li key={b.id}>
              <Link href={`/box/${b.id}`}>
                <Coin image={b.image} ticker={b.ticker.toUpperCase()} size={36} square />
                <span className="nm"><b>{b.name}</b><small>${b.ticker.toUpperCase()} · {CHAIN[b.chain]}{b.test ? ' · test box' : ''}</small></span>
                <span className="cd"><b className="nums mono">{countdown((soon ? (b.opensAt ?? now) : b.closesAt) - now)}</b><small>{soon ? 'opens in' : 'closes in'}</small></span>
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}
