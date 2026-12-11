'use client';

import { type FormEvent, useState } from 'react';
import { Coin } from '@/components/board/Coin';
import { SealedPrice, Tiles } from '@/components/board/Flap';
import { RAISE_CAP, ROBINHOOD_CHAIN_ON } from '@/config';
import { IMAGE_TYPES, MAX_BYTES } from '@/app/api/upload/handler';
import { prepareArt, uploadArt } from '@/lib/image';
import { messageOf } from '@/lib/errors';
import { ALL_DEV, breakdown, pct } from '@/lib/fees';
import { FEE_BPS, type Split, TICKER_RE } from '@/lib/launchpad';

const SPLIT_KEYS: (keyof Split)[] = ['dev', 'holders', 'buyback_burn', 'buyback_keep'];
const SPLIT_LABEL: Record<keyof Split, string> = { dev: 'Dev', holders: 'Holders', buyback_burn: 'Buyback & burn', buyback_keep: 'Buyback & keep' };

type Chain = 'solana' | 'robinhood' | 'both';
const CHAIN_LABEL: Record<Chain, string> = { solana: 'Solana', robinhood: 'Robinhood Chain', both: 'Both' };
const COIN: Record<'solana' | 'robinhood', string> = { solana: 'SOL', robinhood: 'ETH' };
/** Currencies a creator can pay holders in. To confirm with engineering: which tokens the swap supports. */
const PAYOUT = ['SOL', 'USDC'] as const;

type Draft = {
  name: string;
  ticker: string;
  image: string;
  description: string;
  chain: Chain;
  /** Where the auction runs when the coin lives on both chains. */
  home: 'solana' | 'robinhood';
  roomMin: number;
  minRaise: string;
  feeBps: number;
  shared: boolean;
  split: Split;
  payout: (typeof PAYOUT)[number];
};

const INITIAL: Draft = { name: '', ticker: '', image: '', description: '', chain: 'solana', home: 'solana', roomMin: 5, minRaise: '1', feeBps: 100, shared: false, split: ALL_DEV, payout: 'SOL' };

/** The chain the auction runs on, and so the coin bidders pay in. */
const homeOf = (d: Draft): 'solana' | 'robinhood' => (d.chain === 'both' ? d.home : d.chain);

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span>{hint}</span>}</label>
      {children}
    </div>
  );
}

/** The coin as it will sit on the Board, updated as the dev types: the picture as a coin, a sealed price, and the room clock they chose. */
function Preview({ d }: { d: Draft }) {
  const ticker = (d.ticker || 'tkr').toUpperCase();
  const image = d.image.trim();
  const mm = String(d.roomMin).padStart(2, '0');
  return (
    <div className="mk-preview" aria-label="Preview of your box on the board">
      <Coin key={image} image={image || undefined} ticker={ticker} size={72} square />
      <div className="nm">
        <b>{d.name.trim() || 'Your coin'} <small>${ticker}</small></b>
        <span className="chip status" data-state="bidding">Bidding</span>
      </div>
      <div className="px"><Tiles text={`${mm}:00`} /><SealedPrice /></div>
      <p className="hint">This is your row on the board. Bidders see the room clock; the price stays sealed until the box opens. {image ? 'If the picture does not load, the ticker letters show instead.' : 'Add a picture and it becomes your coin.'}</p>
    </div>
  );
}

/** Upload to IPFS through /api/upload, or paste a URL. The stored value is always a URL string. */
function ArtField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [state, setState] = useState<'idle' | 'uploading' | string>('idle');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setState('uploading');
    try {
      onChange(await uploadArt(await prepareArt(file, MAX_BYTES)));
      setState('idle');
    } catch (e) {
      setState(messageOf(e));
    }
  };
  return (
    <Field id="image" label="Image" hint="optional · PNG, JPG, GIF, WebP · up to 1 MB">
      <div className="artrow">
        <label className="cta ghost upload" aria-busy={state === 'uploading'}>
          {state === 'uploading' ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}
          <input type="file" accept={IMAGE_TYPES.join(',')} disabled={state === 'uploading'} onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <div className="input"><input id="image" value={value} placeholder="or paste an https:// link" onChange={(e) => onChange(e.target.value)} /></div>
      </div>
      {state !== 'idle' && state !== 'uploading' && <p className="err">{state}</p>}
    </Field>
  );
}

function SplitEditor({ split, onChange }: { split: Split; onChange: (s: Split) => void }) {
  const set = (k: keyof Split, v: string) => onChange({ ...split, [k]: Math.round(Math.max(0, Math.min(100, Number(v) || 0)) * 100) });
  const sum = SPLIT_KEYS.reduce((a, k) => a + split[k], 0);
  return (
    <div className="row2" style={{ marginTop: 4 }}>
      {SPLIT_KEYS.map((k) => (
        <Field key={k} id={`split-${k}`} label={SPLIT_LABEL[k]}>
          <div className="input" aria-invalid={sum !== 10_000}>
            <input id={`split-${k}`} inputMode="decimal" value={split[k] / 100} onChange={(e) => set(k, e.target.value)} />
            <span>% of dev share</span>
          </div>
        </Field>
      ))}
    </div>
  );
}

function ChainPicker({ d, patch }: { d: Draft; patch: (p: Partial<Draft>) => void }) {
  if (!ROBINHOOD_CHAIN_ON) return <p className="hint">Your coin launches on Solana.</p>;
  return (
    <>
      <div className="seg" role="radiogroup" aria-label="Where the coin lives">
        {(Object.keys(CHAIN_LABEL) as Chain[]).map((c) => (
          <button key={c} type="button" role="radio" aria-checked={d.chain === c} onClick={() => patch({ chain: c })}>{CHAIN_LABEL[c]}</button>
        ))}
      </div>
      {d.chain === 'both' && (
        <Field id="home" label="Home chain" hint="the auction runs here">
          <select id="home" className="input" value={d.home} onChange={(e) => patch({ home: e.target.value as Draft['home'] })}>
            <option value="solana">Solana</option>
            <option value="robinhood">Robinhood Chain</option>
          </select>
          <p className="hint">A slice of the raise seeds a second pool on the other chain, so less of it goes into the home pool. The coin moves between the two pools through LayerZero.</p>
        </Field>
      )}
    </>
  );
}

function Summary({ d }: { d: Draft }) {
  const b = breakdown(d.feeBps, d.shared ? d.split : ALL_DEV);
  const home = homeOf(d);
  const robinhoodOnly = d.chain === 'robinhood';
  return (
    <section className="card pad">
      <div className="h3"><span>Every trade pays {pct(b.grossBps)}</span><span>{robinhoodOnly ? 'on Robinhood Chain' : 'Solana pool'}</span></div>
      {!robinhoodOnly && <div className="est">
        <div><span>Meteora (exchange)</span><b>{pct(b.rheaBps)}</b></div>
        <div><span>Plunk</span><b>{pct(b.protocolBps)}</b></div>
        <div><span>Your share</span><b>{pct(b.devShareBps)}</b></div>
        {d.shared && SPLIT_KEYS.map((k) => (
          <div key={k} style={{ paddingLeft: 12 }}><span>↳ {SPLIT_LABEL[k]}</span><b>{pct(b.buckets[k], 3)}</b></div>
        ))}
        {d.shared && d.split.holders > 0 && <div style={{ paddingLeft: 12 }}><span>↳ Holders paid in</span><b>{d.payout}</b></div>}
      </div>}
      {d.chain !== 'solana' && <p className="hint">The Robinhood Chain split is confirmed when its contracts are ready.</p>}
      <div className="h3" style={{ marginTop: 16 }}><span>Before you launch</span></div>
      <div className="est">
        <div><span>Coin lives on</span><b>{d.chain === 'both' ? `Solana and Robinhood Chain · home ${CHAIN_LABEL[home]}` : CHAIN_LABEL[d.chain]}</b></div>
        <div><span>Bidders pay in</span><b>{COIN[home]}</b></div>
        <div><span>Raise cap</span><b>{RAISE_CAP[home]} per box for the first launches</b></div>
        <div><span>Supply</span><b>fixed at creation · minting switched off</b></div>
        <div><span>Pool</span><b>seeded from the raise · locked for good</b></div>
      </div>
      <button className="cta" type="submit" disabled>Opens on Solana</button>
      <p className="hint">Making a box opens once the Solana program is live on devnet.</p>
    </section>
  );
}

export function MakeForm() {
  const [d, setD] = useState<Draft>(INITIAL);
  const patch = (p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p }));
  const coin = COIN[homeOf(d)];
  const minOk = Number(d.minRaise) > 0;

  return (
    <form className="page narrow gutter in" onSubmit={(e: FormEvent) => e.preventDefault()}>
      <main className="main">
        <section className="card pad sec">
          <h2><span>01</span>Identity</h2>
          <Preview d={d} />
          <div className="row2">
            <Field id="name" label="Name"><div className="input"><input id="name" value={d.name} maxLength={40} placeholder="Frog" onChange={(e) => patch({ name: e.target.value })} /></div></Field>
            <Field id="ticker" label="Ticker" hint="letters and digits">
              <div className="input" aria-invalid={d.ticker !== '' && !TICKER_RE.test(d.ticker)}>
                <span>$</span><input id="ticker" value={d.ticker} maxLength={10} placeholder="frog" onChange={(e) => patch({ ticker: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '') })} />
              </div>
            </Field>
          </div>
          <ArtField value={d.image} onChange={(image) => patch({ image })} />
          <Field id="desc" label="Description" hint="optional"><div className="input"><textarea id="desc" value={d.description} maxLength={280} onChange={(e) => patch({ description: e.target.value })} /></div></Field>
        </section>

        <section className="card pad sec">
          <h2><span>02</span>Where it lives</h2>
          <ChainPicker d={d} patch={patch} />
        </section>

        <section className="card pad sec">
          <h2><span>03</span>The box</h2>
          <div className="row2">
            <Field id="room" label="Bidding room" hint={`${d.roomMin} min`}>
              <input id="room" className="range" type="range" min={2} max={10} step={1} value={d.roomMin} onChange={(e) => patch({ roomMin: Number(e.target.value) })} />
              <p className="hint">2 to 10 minutes. Sealed bids add a fixed 60 s reveal after close.</p>
            </Field>
            <Field id="min" label="Minimum raise">
              <div className="input" aria-invalid={!minOk}><input id="min" inputMode="decimal" value={d.minRaise} onChange={(e) => patch({ minRaise: e.target.value })} /><span>{coin}</span></div>
              <p className="hint">Below this at close, the box fails and everyone is refunded in full.</p>
            </Field>
          </div>
        </section>

        <section className="card pad sec">
          <h2><span>04</span>Trading fee</h2>
          <Field id="fee" label="Fee per trade" hint={pct(d.feeBps)}>
            <input id="fee" className="range" type="range" min={FEE_BPS[0]} max={FEE_BPS[1]} step={10} value={d.feeBps} onChange={(e) => patch({ feeBps: Number(e.target.value) })} />
            <p className="hint">Paid in {coin}. Meteora keeps 20% of it, Plunk 5%, you 75%. Fixed for the life of the coin.</p>
          </Field>
          <label className="toggle"><input type="checkbox" checked={d.shared} onChange={(e) => patch({ shared: e.target.checked })} /> Share your 75% with holders and buybacks</label>
          {d.shared && <SplitEditor split={d.split} onChange={(split) => patch({ split })} />}
          {d.shared && d.split.holders > 0 && (
            <Field id="payout" label="Pay holders in" hint="swapped on the coin's chain">
              <select id="payout" className="input" value={d.payout} onChange={(e) => patch({ payout: e.target.value as Draft['payout'] })}>
                {PAYOUT.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <p className="hint">Holders are paid every 12 hours by their lowest balance in that window, and claim from their own wallet.</p>
            </Field>
          )}
          {d.shared && <p className="hint">Later you can only move more away from yourself, never back.</p>}
        </section>
      </main>
      <aside className="side">
        <Summary d={d} />
      </aside>
    </form>
  );
}
