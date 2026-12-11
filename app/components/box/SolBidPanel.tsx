'use client';

import { type FormEvent, useState } from 'react';
import { useStatus } from '@/components/box/XChainPanel';
import { networkId } from '@/config';
import { type SolWallet } from '@/hooks/useSolana';
import { messageOf } from '@/lib/errors';
import type { LaunchBox } from '@/lib/launchpad';
import { SOL_ASSET, sendSol } from '@/lib/solwallet';
import { beforeCutoff, type Quote, toUnits, xchainLive } from '@/lib/xchain';

type SolBidPanelProps = { box: LaunchBox; nowNs: number; sw: SolWallet };

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Asks the quote route for a 1Click deposit address that turns `lamports` of SOL into a bid for `addr`. */
async function quoteFor(boxId: number, addr: string, lamports: string): Promise<Quote> {
  const r = await fetch('/api/xchain/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ boxId, originAsset: SOL_ASSET, amount: lamports, refundTo: addr, solTo: addr, dry: false }),
  });
  const j = (await r.json()) as { quote?: Quote; error?: string };
  if (!r.ok || !j.quote) throw new Error(j.error ?? 'no quote');
  return j.quote;
}

function Connect({ sw }: { sw: SolWallet }) {
  if (!sw.wallets.length) return <p className="fine">No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, then reload.</p>;
  return (
    <>
      {sw.wallets.map((w) => (
        <button key={w.name} className="cta" type="button" onClick={() => void sw.connect(w)}>Connect {w.name}</button>
      ))}
      {sw.error && <p className="err">{sw.error}</p>}
    </>
  );
}

/** A Solana box takes bids from Solana wallets: SOL goes through 1Click and lands as a market bid on NEAR. */
export function SolBidPanel({ box, nowNs, sw }: SolBidPanelProps) {
  const [amount, setAmount] = useState('0.1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [sig, setSig] = useState('');
  const status = useStatus(sig ? quote?.depositAddress : undefined);

  if (!xchainLive(networkId)) return <p className="fine">This coin lives on Solana. Solana bids go through NEAR Intents, which settles on mainnet only.</p>;
  if (!sw.wallet || !sw.account) return <Connect sw={sw} />;
  const { wallet, account } = sw;
  const lamports = toUnits(amount, 9);
  const open = beforeCutoff(box.close_at, nowNs / 1e6);

  const bid = async (e: FormEvent) => {
    e.preventDefault();
    if (!lamports || !open) return;
    setBusy(true);
    setError('');
    try {
      const q = await quoteFor(box.id, account.address, lamports);
      setQuote(q);
      setSig(await sendSol(wallet, account, q.depositAddress, BigInt(q.amountIn)));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void bid(e)}>
      <p className="fine">Connected <b className="mono">{short(account.address)}</b>. Coins and any refund come back to this address.</p>
      <div className="field">
        <label htmlFor="solamt">Amount <span>SOL</span></label>
        <div className="input big" aria-invalid={amount !== '' && !lamports}><input id="solamt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /><span>SOL</span></div>
      </div>
      {!sig && (
        <button className="cta" type="submit" disabled={busy || !lamports || !open}>
          {!open ? 'Solana bids closed (5 min before close)' : busy ? 'Confirm in your wallet…' : `Bid ${amount} SOL`}
        </button>
      )}
      {sig && quote && (
        <div className="est" style={{ marginTop: 12 }}>
          <div><span>Sent</span><b>{quote.amountInFormatted} SOL</b></div>
          <div><span>Arrives as</span><b>≈ {quote.amountOutFormatted} wNEAR market bid</b></div>
          <div><span>Status</span><b className="pu" data-testid="sol-bid-status">{status?.status ?? 'waiting for deposit'}</b></div>
        </div>
      )}
      {error && <p className="err">{error}</p>}
      <p className="fine">Market bid. It arrives within about 15 minutes. The raise is capped per Solana box; a bid over the cap becomes a credit that can be sent back to this address.</p>
    </form>
  );
}
