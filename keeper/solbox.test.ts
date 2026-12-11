import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boxSeed, chunks, deliveredIds, deliveryMemo, metadataUri, nextStep, pendingDeliveries, pendingRefunds, POOL_COINS, poolFeeBps, type SolBidView, toSpl, TOTAL_SUPPLY } from './solbox.ts';

const ONE_NEAR_COIN = 10n ** 24n;
const SOL = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

function view(id: number, coins: bigint, paid = false, to: string | null = SOL): SolBidView {
  return { bid: { id, budget: '0', tokens: (coins * ONE_NEAR_COIN).toString(), refund: '0', coins_paid: paid, refund_paid: false }, sol_to: to };
}

function refundView(id: number, budget: string, refund: string, refundPaid = false, to: string | null = SOL): SolBidView {
  return { bid: { id, budget, tokens: '0', refund, coins_paid: false, refund_paid: refundPaid }, sol_to: to };
}

describe('amounts', () => {
  it('maps 24-decimal coins to 9-decimal SPL coins, rounding down', () => {
    assert.equal(toSpl(ONE_NEAR_COIN), 1_000_000_000n);
    assert.equal(toSpl(ONE_NEAR_COIN + 999_999_999_999_999n), 1_000_000_000n, 'sub-unit dust dropped');
  });
  it('seeds the pool with half of a 1B supply', () => {
    assert.equal(POOL_COINS * 2n, TOTAL_SUPPLY);
    assert.equal(POOL_COINS, toSpl(500_000_000n * ONE_NEAR_COIN));
  });
  it('accepts only the fee range a box can have', () => {
    assert.equal(poolFeeBps(300), 300);
    assert.throws(() => poolFeeBps(301));
    assert.throws(() => poolFeeBps(49));
  });
});

describe('what to do next', () => {
  it('sets up a released box, delivers a live one, leaves the rest', () => {
    const s = { released: '0', returned: '0', mint: null, pool: null };
    assert.equal(nextStep({ ...s, status: 'Released' }), 'setup');
    assert.equal(nextStep({ ...s, status: 'Live' }), 'deliver');
    assert.equal(nextStep({ ...s, status: 'Bidding' }), null);
    assert.equal(nextStep({ ...s, status: 'Returned' }), null);
    assert.equal(nextStep(null), null, 'a NEAR box');
  });
  it('delivers only unpaid winners with an address', () => {
    const d = pendingDeliveries([view(0, 10n), view(1, 0n), view(2, 5n, true), view(3, 7n, false, null)]);
    assert.deepEqual(d, [{ bidId: 0, to: SOL, amount: 10n * 1_000_000_000n }]);
  });
  it('batches', () => {
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  });
});

describe('refunds to claim for Solana bidders', () => {
  const rows = [refundView(0, '5', '2'), refundView(1, '5', '0'), refundView(2, '5', '2', true), refundView(3, '5', '2', false, null)];
  it('in an Open box, the unclaimed unfilled part of bids with a Solana address', () => {
    assert.deepEqual(pendingRefunds('Open', rows), [0]);
  });
  it('in a Failed box, every unclaimed bid with a Solana address', () => {
    assert.deepEqual(pendingRefunds('Failed', rows), [0, 1]);
  });
  it('nothing before the box settles', () => {
    assert.deepEqual(pendingRefunds('Bidding', rows), []);
    assert.deepEqual(pendingRefunds('Opening', rows), []);
  });
});

describe('box keypair seeds', () => {
  it('are stable per box and differ by box and purpose', () => {
    const k = new Uint8Array(64).fill(7);
    assert.deepEqual(boxSeed(k, 1, 'mint'), boxSeed(k, 1, 'mint'));
    assert.notDeepEqual(boxSeed(k, 1, 'mint'), boxSeed(k, 2, 'mint'));
    assert.notDeepEqual(boxSeed(k, 1, 'mint'), boxSeed(k, 1, 'position'));
    assert.equal(boxSeed(k, 1, 'mint').length, 32);
  });
});

describe('delivery memos', () => {
  it('round-trip, and only for the same box', () => {
    const memos = [`[24] ${deliveryMemo(3, [0, 4])}`, null, `[20] ${deliveryMemo(31, [9])}; [5] other`, deliveryMemo(3, [7])];
    assert.deepEqual([...deliveredIds(3, memos)].sort(), [0, 4, 7]);
    assert.deepEqual([...deliveredIds(31, memos)], [9]);
    assert.equal(deliveredIds(1, memos).size, 0);
  });
});

describe('metadata link', () => {
  it('keeps a short https URL and drops data URLs and long links', () => {
    assert.equal(metadataUri('https://x.io/a.png'), 'https://x.io/a.png');
    assert.equal(metadataUri('data:image/png;base64,AAAA'), '');
    assert.equal(metadataUri(`https://x.io/${'a'.repeat(200)}`), '');
  });
});
