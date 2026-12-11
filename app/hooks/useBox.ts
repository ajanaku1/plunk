'use client';

import { useCallback, useEffect, useState } from 'react';
import { launchpadId } from '@/config';
import { messageOf } from '@/lib/errors';
import type { LaunchBox } from '@/lib/launchpad';
import { useNear } from '@/providers/near-provider';

const POLL_MS = 4000;

export type BoxData = {
  /** undefined while loading, null when no such box */
  box: LaunchBox | null | undefined;
  nowNs: number;
  error: string;
  refresh: () => Promise<void>;
};

/** Polls the box; ticks a wall clock in block-time units. */
export function useBox(id: number): BoxData {
  const { view } = useNear();
  const [box, setBox] = useState<LaunchBox | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [nowNs, setNowNs] = useState(() => Date.now() * 1e6);

  const refresh = useCallback(async () => {
    try {
      const b = (await view({ contractId: launchpadId, method: 'get_box', args: { id } })) as LaunchBox | null;
      setBox(b);
      setError('');
    } catch (e) {
      setError(messageOf(e));
    }
  }, [view, id]);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), POLL_MS);
    const tick = setInterval(() => setNowNs(Date.now() * 1e6), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [refresh]);

  return { box, nowNs, error, refresh };
}
