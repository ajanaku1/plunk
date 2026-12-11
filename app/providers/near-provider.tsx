'use client';

import { createContext, type PropsWithChildren, useCallback, useContext, useMemo } from 'react';

import { networkId, rpcUrls } from '@/config';
import { makeRpc } from '@/lib/rpc';

export type ViewParams = { contractId: string; method: string; args?: Record<string, unknown> };

/** Read-only access to the old NEAR boxes. New launches do not happen on NEAR, so there is no wallet here. */
type NearContextValue = {
  view: (p: ViewParams) => Promise<unknown>;
  balance: (accountId: string) => Promise<bigint>;
};

const NearContext = createContext<NearContextValue | undefined>(undefined);

export function NearProvider({ children }: PropsWithChildren) {
  // Falls back to the next endpoint only when one is down, so contract errors keep their message.
  const rpc = useMemo(() => makeRpc(rpcUrls[networkId]), []);
  const view = useCallback((p: ViewParams) => rpc.callFunction({ contractId: p.contractId, method: p.method, args: p.args ?? {} }), [rpc]);
  const balance = useCallback(async (id: string) => (await rpc.viewAccount({ accountId: id })).amount, [rpc]);
  const value = useMemo(() => ({ view, balance }), [view, balance]);
  return <NearContext.Provider value={value}>{children}</NearContext.Provider>;
}

export function useNear(): NearContextValue {
  const ctx = useContext(NearContext);
  if (!ctx) throw new Error('useNear must be used inside NearProvider');
  return ctx;
}
