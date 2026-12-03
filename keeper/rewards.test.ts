import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { describe, it } from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { allocate, claimMessage, lowestBalances, node, proof, tree } from './rewards.ts';

const N = 10n ** 24n;
const LP = 'plunk.test.near';
// Throwaway test keys (seeds of all 1s and all 2s), shared with contracts/integration/tests/rewards.rs.
const A = 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9';
const B = '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu';
const ROOT_E0 = '0cdd744d3df2b2e3721304876f3b646782b5c677126f5b82bf223bd4a69f0025';
const ROOT_E1 = '4bbb9d4301cf0fbec5599c0fe0a5f61bdda8113588bfada285f999e61b811a8a';
const SIG_A_E0 = 'fsHRbnRUbQjuLVK3yrLahaxVYwQqEgwdS5EhkhokUcd3ftwZkAs9xh4dmBHAwnAzTPDeakVoJk1apkpj59cNeV1';

function seedKey(fill: number): { priv: ReturnType<typeof createPrivateKey>; addr: string } {
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, fill)]);
  const priv = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  return { priv, addr: new PublicKey(createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32)).toBase58() };
}

describe('who earns', () => {
  it('a holder who bought after the first snapshot earns nothing this epoch', () => {
    const snaps = [new Map([[A, 10n]]), new Map([[A, 10n], [B, 50n]])];
    assert.deepEqual([...lowestBalances(snaps, new Set())], [[A, 10n]]);
  });
  it('earns from the lowest snapshot, and excluded accounts earn nothing', () => {
    const snaps = [new Map([[A, 10n], [B, 9n], ['pool', 99n]]), new Map([[A, 4n], [B, 9n], ['pool', 99n]])];
    assert.deepEqual([...lowestBalances(snaps, new Set(['pool']))], [[A, 4n], [B, 9n]]);
  });
  it('splits pro rata, rounding down', () => {
    assert.deepEqual(allocate(new Map([[A, 1n], [B, 2n]]), 10n), [{ addr: A, amount: 3n }, { addr: B, amount: 6n }]);
    assert.deepEqual(allocate(new Map(), 10n), []);
  });
});

describe('merkle tree, same as rewards.rs', () => {
  it('matches the roots the sandbox test posts', () => {
    assert.equal(tree(0, [{ addr: A, amount: 4n * N }]).root, ROOT_E0);
    assert.equal(tree(1, [{ addr: A, amount: 3n * N }, { addr: B, amount: 3n * N }]).root, ROOT_E1);
  });
  it('proofs lead back to the root, odd leaves included', () => {
    const allocs = [A, B, A, B, A].map((addr, i) => ({ addr, amount: BigInt(i + 1) }));
    const t = tree(7, allocs);
    t.leaves.forEach((l, i) => {
      assert.equal(proof(t, i).reduce((h, p) => node(h, Buffer.from(p, 'hex')), l).toString('hex'), t.root);
    });
  });
});

describe('claim message', () => {
  it('is what the sandbox test signatures sign', () => {
    const a = seedKey(1);
    assert.equal(a.addr, A);
    assert.equal(seedKey(2).addr, B);
    const sig = sign(null, Buffer.from(claimMessage(LP, 0, 4n * N, 'alice.test.near')), a.priv);
    assert.equal(Buffer.from(sig).toString('hex'), Buffer.from(bs58decode(SIG_A_E0)).toString('hex'));
  });
});

function bs58decode(s: string): Uint8Array {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = 0n;
  for (const ch of s) n = n * 58n + BigInt(alphabet.indexOf(ch));
  return Uint8Array.from(Buffer.from(n.toString(16).padStart(128, '0'), 'hex'));
}
