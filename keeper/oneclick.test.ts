import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextForward, quoteBody, SOL_NATIVE, type Status } from './oneclick.ts';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const D = 'bb7907c09a47c9ee804988ca7bc87bf6a1761a5a5c070e1af42433c9f3b5f77e';
const noted = { deposit: D, amount_out: null };

function status(st: string, minutesLeft = 600, amountOut: string | null = null): Status {
  return { status: st, quoteResponse: { quote: { deadline: new Date(NOW + minutesLeft * 60_000).toISOString() } }, swapDetails: { amountOut } };
}

describe('next step for a forward', () => {
  it('quotes when nothing is noted, and stops once finished', () => {
    assert.equal(nextForward(null, false, null, NOW).kind, 'quote');
    assert.deepEqual(nextForward({ deposit: D, amount_out: '5' }, true, null, NOW), { kind: 'done', amountOut: '5' });
  });
  it('sends only on a fresh, unfunded quote', () => {
    assert.equal(nextForward(noted, false, status('PENDING_DEPOSIT'), NOW).kind, 'send');
    assert.equal(nextForward(noted, false, status('PENDING_DEPOSIT', 5), NOW).kind, 'quote', 'about to expire');
    assert.equal(nextForward(noted, false, null, NOW).kind, 'quote', '1Click forgot it');
  });
  it('never sends again once the deposit address is registered', () => {
    for (const st of ['PENDING_DEPOSIT', 'KNOWN_DEPOSIT_TX', 'PROCESSING']) assert.equal(nextForward(noted, true, status(st), NOW).kind, 'wait');
    assert.equal(nextForward(noted, true, null, NOW).kind, 'wait');
  });
  it('finishes with what arrived, or flags a refund for the owner', () => {
    assert.deepEqual(nextForward(noted, true, status('SUCCESS', 600, '3071190'), NOW), { kind: 'finish', amountOut: '3071190' });
    for (const st of ['REFUNDED', 'FAILED', 'INCOMPLETE_DEPOSIT']) assert.equal(nextForward(noted, true, status(st), NOW).kind, 'stuck');
  });
});

describe('quote', () => {
  it('is a real (not dry) exact-input swap from wNEAR, refunded to the keeper on NEAR', () => {
    const b = quoteBody({ amount: 5n, asset: SOL_NATIVE, recipient: 'Vault111', refundTo: 'keeper.near', nowMs: NOW });
    assert.equal(b.dry, false);
    assert.equal(b.originAsset, 'nep141:wrap.near');
    assert.equal(b.amount, '5');
    assert.equal(b.refundTo, 'keeper.near');
    assert.equal(b.deadline, '2026-12-02T12:00:00.000Z');
  });
});
