'use client';

import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { connectWallet, onWalletsChange, type SolAccount, solanaWallets, type Wallet } from '@/lib/solwallet';

const LAST = 'plunk.solwallet';

type SolWalletValue = {
  /** Installed wallets that can send on our Solana network. */
  wallets: Wallet[];
  wallet: Wallet | undefined;
  account: SolAccount | undefined;
  connecting: boolean;
  connect: (w: Wallet) => Promise<void>;
  disconnect: () => void;
};

const SolWalletContext = createContext<SolWalletValue | undefined>(undefined);

/** Solana wallets through the Wallet Standard. Remembers the last wallet by name and reconnects to it on load. */
export function SolWalletProvider({ children }: PropsWithChildren) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [wallet, setWallet] = useState<Wallet | undefined>();
  const [account, setAccount] = useState<SolAccount | undefined>();
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const read = () => setWallets(solanaWallets());
    read();
    return onWalletsChange(read);
  }, []);

  const connect = useCallback(async (w: Wallet) => {
    setConnecting(true);
    try {
      setAccount(await connectWallet(w));
      setWallet(w);
      localStorage.setItem(LAST, w.name);
    } finally {
      setConnecting(false);
    }
  }, []);

  // Reconnect to the wallet used last time, once it has registered. A refusal leaves the visitor signed out.
  useEffect(() => {
    if (account) return;
    const last = localStorage.getItem(LAST);
    const w = last ? wallets.find((x) => x.name === last) : undefined;
    if (w) connect(w).catch(() => localStorage.removeItem(LAST));
  }, [wallets, account, connect]);

  const disconnect = useCallback(() => {
    localStorage.removeItem(LAST);
    setWallet(undefined);
    setAccount(undefined);
  }, []);

  const value = useMemo(() => ({ wallets, wallet, account, connecting, connect, disconnect }), [wallets, wallet, account, connecting, connect, disconnect]);
  return <SolWalletContext.Provider value={value}>{children}</SolWalletContext.Provider>;
}

export function useSolWallet(): SolWalletValue {
  const ctx = useContext(SolWalletContext);
  if (!ctx) throw new Error('useSolWallet must be used inside SolWalletProvider');
  return ctx;
}
