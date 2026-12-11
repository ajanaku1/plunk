'use client';

import { useCallback, useEffect, useState } from 'react';
import { launchpadId } from '@/config';
import { type SolWallet, useSolWallet } from '@/hooks/useSolana';
import { messageOf } from '@/lib/errors';
import { formatNear } from '@/lib/format';
import { type Claimable, claimMessage, TO_SOLANA, validNearAccount } from '@/lib/rewards';
import { signText } from '@/lib/solwallet';

/** The connected wallet's rewards; `reload` re-reads after a claim. */
function useClaims(addr: string | undefined): { claims: Claimable[] | undefined; error: string; reload: () => void } {
  const [claims, setClaims] = useState<Claimable[]>();
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!addr) return;
    fetch(`/api/rewards?addr=${addr}`)
      .then(async (r) => {
        const body = (await r.json()) as { claims?: Claimable[]; error?: string };
        if (!r.ok || !body.claims) throw new Error(body.error ?? 'lookup failed');
        setClaims(body.claims);
      })
      .catch((e: unknown) => setError(messageOf(e)));
  }, [addr, tick]);
  return { claims, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}

/** Signs a claim with the Solana wallet and has the relayer submit it; returns the NEAR transaction hash. */
async function claim(sw: SolWallet, c: Claimable, to: string | null): Promise<string> {
  if (!sw.wallet || !sw.account) throw new Error('connect a wallet first');
  const signature = await signText(sw.wallet, sw.account, claimMessage(launchpadId, c.epoch, c.amount, to ?? TO_SOLANA));
  const body = { epoch: c.epoch, sol_addr: sw.account.address, amount: c.amount, proof: c.proof, to, signature };
  const r = await fetch('/api/rewards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = (await r.json()) as { txHash?: string; error?: string };
  if (!r.ok || !out.txHash) throw new Error(out.error ?? 'claim failed');
  return out.txHash;
}

type DestProps = { toNear: boolean; setToNear: (v: boolean) => void; account: string; setAccount: (v: string) => void };

function Destination({ toNear, setToNear, account, setAccount }: DestProps) {
  return (
    <div className="field">
      <div className="seg full" role="group" aria-label="Where your NEAR goes">
        <button type="button" aria-pressed={!toNear} onClick={() => setToNear(false)}>NEAR on Solana</button>
        <button type="button" aria-pressed={toNear} onClick={() => setToNear(true)}>Native NEAR</button>
      </div>
      {toNear
        ? <input className="input" placeholder="your-account.near" value={account} onChange={(e) => setAccount(e.target.value.trim())} aria-label="NEAR account" />
        : <p className="fine">Sent to this wallet as wNEAR on Solana. 1Click costs about 0.059 NEAR per transfer; payouts under 0.1 NEAR wait until they are worth sending.</p>}
    </div>
  );
}

function Connect({ sw }: { sw: SolWallet }) {
  return (
    <section className="card pad">
      <p className="fine">Rewards are paid to $PLUNK holders on Solana. Connect the wallet that holds yours.</p>
      {sw.wallets.length === 0 && <p className="fine">No Solana wallet found in this browser.</p>}
      {sw.wallets.map((w) => <button key={w.name} className="cta" type="button" onClick={() => void sw.connect(w)}>Connect {w.name}</button>)}
      {sw.error && <p className="fine err">{sw.error}</p>}
    </section>
  );
}

/** $PLUNK holders: connect a Solana wallet, see each epoch's NEAR, claim it to Solana or a NEAR account. */
export function RewardsPanel() {
  const sw = useSolWallet();
  const { claims, error, reload } = useClaims(sw.account?.address);
  const [toNear, setToNear] = useState(false);
  const [account, setAccount] = useState('');
  const [status, setStatus] = useState('');
  const to = toNear ? account : null;
  const ready = !toNear || validNearAccount(account);

  const onClaim = async (c: Claimable) => {
    setStatus(`Signing epoch ${c.epoch}…`);
    try {
      setStatus(`Claimed epoch ${c.epoch}: ${await claim(sw, c, to)}`);
      reload();
    } catch (e) {
      setStatus(messageOf(e));
    }
  };

  if (!sw.account) return <Connect sw={sw} />;
  const open = claims?.filter((c) => !c.claimed) ?? [];
  return (
    <section className="card pad">
      <Destination toNear={toNear} setToNear={setToNear} account={account} setAccount={setAccount} />
      {claims === undefined && !error && <p className="fine">Looking up your rewards…</p>}
      {error && <p className="fine err">{error}</p>}
      {claims && open.length === 0 && <p className="fine">Nothing to claim yet. Each 12-hour epoch pays from your lowest balance in it.</p>}
      <div className="est">
        {open.map((c) => (
          <div key={c.epoch}>
            <span>Epoch {c.epoch}</span>
            <button className="cta ghost" type="button" disabled={!ready} onClick={() => void onClaim(c)}>Claim {formatNear(c.amount, 4)} NEAR</button>
          </div>
        ))}
      </div>
      {status && <p className="fine" data-testid="rewards-status">{status}</p>}
    </section>
  );
}
