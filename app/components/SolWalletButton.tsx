'use client';

import { useEffect, useRef, useState } from 'react';
import { messageOf } from '@/lib/errors';
import { SOL_CHAIN } from '@/lib/solwallet';
import { useSolWallet } from '@/providers/sol-wallet';
import { useToast } from '@/providers/toast';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const explorer = (a: string) => `https://explorer.solana.com/address/${a}${SOL_CHAIN === 'solana:devnet' ? '?cluster=devnet' : ''}`;

/** Connect a Solana wallet, or the connected address with a small menu. `rail` sits at the foot of the side rail. */
export function SolWalletButton({ rail = false }: { rail?: boolean }) {
  const { wallets, account, connecting, connect, disconnect } = useSolWallet();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const pick = (i: number) => {
    setOpen(false);
    const w = wallets[i];
    if (w) connect(w).catch((e: unknown) => notify(messageOf(e)));
  };
  const copy = (a: string) => navigator.clipboard?.writeText(a).then(() => notify('Address copied.')).catch(() => notify(a));

  const cls = rail ? 'connect rail-connect' : 'connect';
  let button;
  if (connecting) button = <button className={`${cls} on`} disabled aria-busy="true">Connecting…</button>;
  else if (account) button = <button className={`${cls} on`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}><span className="dot" /><span>{short(account.address)}</span></button>;
  else if (wallets.length === 1) button = <button className={cls} onClick={() => pick(0)}><span className="long">Connect Solana wallet</span><span className="short">Connect</span></button>;
  else button = <button className={cls} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}><span className="long">Connect Solana wallet</span><span className="short">Connect</span></button>;

  return (
    <div className={rail ? 'wallet rail-wallet' : 'wallet'} ref={box}>
      {button}
      {open && account && (
        <div className="menu" role="menu">
          <div className="menu-head"><div className="mono" style={{ wordBreak: 'break-all' }}>{account.address}</div><div className="hint">Solana {SOL_CHAIN === 'solana:devnet' ? 'devnet' : 'mainnet'}</div></div>
          <button role="menuitem" onClick={() => copy(account.address)}>Copy address</button>
          <a role="menuitem" href={explorer(account.address)} target="_blank" rel="noreferrer">View on explorer</a>
          <button role="menuitem" className="danger" onClick={() => { setOpen(false); disconnect(); }}>Disconnect</button>
        </div>
      )}
      {open && !account && (
        <div className="menu" role="menu">
          {wallets.length === 0 ? (
            <div className="menu-head">No Solana wallet found in this browser. Install one, such as Phantom or Solflare, then reload.</div>
          ) : (
            wallets.map((w, i) => <button key={w.name} role="menuitem" onClick={() => pick(i)}>{w.name}</button>)
          )}
        </div>
      )}
    </div>
  );
}
