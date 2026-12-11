import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Account, JsonRpcProvider } from 'near-api-js';
import { type FwdCtx, runForward } from './forward.ts';
import { SOL_NATIVE } from './oneclick.ts';

const D = 'bb7907c09a47c9ee804988ca7bc87bf6a1761a5a5c070e1af42433c9f3b5f77e';
const NOW = Date.parse('2026-12-01T12:00:00Z');
const job = { id: 'box:0', amount: 5n, asset: SOL_NATIVE, recipient: 'Vault111' };

/** A fake chain: the launchpad's forward record, wNEAR registrations, and 1Click's status for D. */
function world() {
  const w = { fwd: null as { deposit: string; amount_out: string | null } | null, registered: false, oneClick: 'PENDING_DEPOSIT', sends: 0, quotes: 0 };
  const rpc = {
    callFunction: async ({ method }: { method: string }) => (method === 'get_forward' ? w.fwd : w.registered ? { total: '1' } : null),
  } as unknown as JsonRpcProvider;
  const near = {
    accountId: 'keeper.near',
    callFunction: async ({ methodName, args }: { methodName: string; args: { deposit?: string; amount_out?: string } }) => {
      if (methodName === 'note_forward') w.fwd = { deposit: args.deposit as string, amount_out: null };
      if (methodName === 'finish_forward' && w.fwd) w.fwd.amount_out = args.amount_out as string;
    },
    signAndSendTransaction: async () => {
      w.sends += 1;
      w.registered = true;
    },
  } as unknown as Account;
  globalThis.fetch = (async (url: string) => {
    if (url.includes('/v0/quote')) {
      w.quotes += 1;
      return new Response(JSON.stringify({ quote: { depositAddress: D } }));
    }
    const deadline = new Date(NOW + 3_600_000).toISOString();
    return new Response(JSON.stringify({ status: w.oneClick, quoteResponse: { quote: { deadline } }, swapDetails: { amountOut: w.oneClick === 'SUCCESS' ? '3071190' : null } }));
  }) as typeof fetch;
  const c: FwdCtx = { rpc, near, launchpad: 'plunk.near', wnear: 'wrap.near' };
  return { w, c };
}

describe('a forward across keeper runs', () => {
  it('quotes, notes and sends once, waits, then finishes with what arrived', async () => {
    const { w, c } = world();
    assert.equal(await runForward(c, job, NOW), null);
    assert.deepEqual([w.quotes, w.sends, w.fwd?.deposit], [1, 1, D]);
    w.oneClick = 'PROCESSING';
    assert.equal(await runForward(c, job, NOW), null);
    w.oneClick = 'PENDING_DEPOSIT'; // 1Click hasn't seen it yet: still must not resend
    assert.equal(await runForward(c, job, NOW), null);
    assert.equal(w.sends, 1);
    w.oneClick = 'SUCCESS';
    assert.equal(await runForward(c, job, NOW), '3071190');
    assert.equal(await runForward(c, job, NOW), '3071190');
    assert.deepEqual([w.quotes, w.sends, w.fwd?.amount_out], [1, 1, '3071190']);
  });
  it('resends on the noted quote if a run stopped between noting and sending', async () => {
    const { w, c } = world();
    w.fwd = { deposit: D, amount_out: null };
    await runForward(c, job, NOW);
    assert.deepEqual([w.quotes, w.sends], [0, 1]);
  });
  it('stops for the owner when 1Click refunds', async () => {
    const { w, c } = world();
    w.fwd = { deposit: D, amount_out: null };
    w.registered = true;
    w.oneClick = 'REFUNDED';
    await assert.rejects(runForward(c, job, NOW), /REFUNDED/);
  });
});
