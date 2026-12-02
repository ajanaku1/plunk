'use client';

import { useCallback, useEffect, useState } from 'react';
import { launchpadId } from '@/config';
import { messageOf } from '@/lib/errors';
import type { SolBidView, SolBox } from '@/lib/solana';
import { connectWallet, onWalletsChange, type SolAccount, solanaWallets, type Wallet } from '@/lib/solwallet';
import { useNear } from '@/providers/near-provider';

/** A box's Solana side: null for a NEAR box, undefined while loading. Re-reads when `refreshKey` changes. */
export function useSolBox(boxId: number, refreshKey: unknown): { sol: SolBox | null | undefined; rows: SolBidView[] } {
  const { view } = useNear();
  const [sol, setSol] = useState<SolBox | null>();
  const [rows, setRows] = useState<SolBidView[]>([]);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const s = (await view({ contractId: launchpadId, method: 'get_sol_box', args: { box_id: boxId } })) as SolBox | null;
      const r = s ? ((await view({ contractId: launchpadId, method: 'get_sol_bids', args: { box_id: boxId, from: 0, limit: 500 } })) as SolBidView[]) : [];
      if (live) {
        setSol(s);
        setRows(r);
      }
    };
    // on a failed read stay unknown (no bid panel) rather than guess NEAR; the next refresh retries
    load().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [view, boxId, refreshKey]);
  return { sol, rows };
}

export type SolWallet = {
  wallets: Wallet[];
  wallet: Wallet | undefined;
  account: SolAccount | undefined;
  connect: (w: Wallet) => Promise<void>;
  error: string;
};

/** The browser's Solana wallets and the one the user connected on this page. */
export function useSolWallet(): SolWallet {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [wallet, setWallet] = useState<Wallet>();
  const [account, setAccount] = useState<SolAccount>();
  const [error, setError] = useState('');
  useEffect(() => {
    const read = () => setWallets(solanaWallets());
    read();
    return onWalletsChange(read);
  }, []);
  const connect = useCallback(async (w: Wallet) => {
    setError('');
    try {
      setAccount(await connectWallet(w));
      setWallet(w);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);
  return { wallets, wallet, account, connect, error };
}

/** True when the owner has switched Solana boxes on (a keeper and a raise cap are set). */
export function useSolanaOn(): boolean {
  const { view } = useNear();
  const [on, setOn] = useState(false);
  useEffect(() => {
    view({ contractId: launchpadId, method: 'get_sol_config' })
      .then((c) => {
        const { keeper, max_raise } = c as { keeper: string | null; max_raise: string };
        setOn(!!keeper && BigInt(max_raise) > 0n);
      })
      .catch(() => setOn(false));
  }, [view]);
  return on;
}
