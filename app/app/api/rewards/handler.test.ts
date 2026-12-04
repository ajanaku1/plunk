import { describe, expect, it } from 'vitest';
import type { ClaimRequest } from '@/lib/rewards';
import { type Deps, type Epoch, findClaims, relayClaim } from './handler';
import { leaf } from './merkle';

// Same throwaway keys, roots and signatures as keeper/rewards.test.ts and contracts/integration/tests/rewards.rs.
const N = 10n ** 24n;
const A = 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9';
const B = '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu';
const ROOT_E0 = '0cdd744d3df2b2e3721304876f3b646782b5c677126f5b82bf223bd4a69f0025';
const ROOT_E1 = '4bbb9d4301cf0fbec5599c0fe0a5f61bdda8113588bfada285f999e61b811a8a';
const SIG_A_E0 = 'fsHRbnRUbQjuLVK3yrLahaxVYwQqEgwdS5EhkhokUcd3ftwZkAs9xh4dmBHAwnAzTPDeakVoJk1apkpj59cNeV1';
const SIG_B_E1 = '3fdwRervRBBabVXXf3th5KDvqoG2reoxAsS9ykepdEemTCsCWVh6Pohc2xRinX6ZaAQ8kN6spmnNCJJTKeREdQ5t';

const EPOCHS: Epoch[] = [
  { root: ROOT_E0, total: (4n * N).toString(), claimed: '0' },
  { root: ROOT_E1, total: (6n * N).toString(), claimed: '0' },
];
const HOLDERS: [string, string][][] = [[[A, '10']], [[A, '5'], [B, '5']]];

function deps(claimed = new Set<string>()): Deps & { sent: ClaimRequest[] } {
  const sent: ClaimRequest[] = [];
  return {
    sent, launchpadId: 'plunk.test.near',
    nextEpoch: async () => 2,
    epoch: async (n) => EPOCHS[n] ?? null,
    holders: async (n) => HOLDERS[n] ?? [],
    claimed: async (n, addr) => claimed.has(`${n}:${addr}`),
    submit: async (c) => {
      sent.push(c);
      return 'tx1';
    },
  };
}

const claimA0: ClaimRequest = { epoch: 0, sol_addr: A, amount: (4n * N).toString(), proof: [], to: 'alice.test.near', signature: SIG_A_E0 };
const claimB1: ClaimRequest = { epoch: 1, sol_addr: B, amount: (3n * N).toString(), proof: [leaf(1, A, 3n * N).toString('hex')], to: null, signature: SIG_B_E1 };

describe('finding rewards', () => {
  it('rebuilds the posted trees: A earns in both epochs, B (a late buyer) only in epoch 1', async () => {
    const d = deps(new Set([`0:${A}`]));
    expect(await findClaims(A, d)).toEqual([
      { epoch: 0, amount: (4n * N).toString(), proof: [], claimed: true },
      { epoch: 1, amount: (3n * N).toString(), proof: [leaf(1, B, 3n * N).toString('hex')], claimed: false },
    ]);
    expect(await findClaims(B, d)).toEqual([{ epoch: 1, amount: (3n * N).toString(), proof: claimB1.proof, claimed: false }]);
  });
  it('refuses a non-Solana address', async () => {
    await expect(findClaims('alice.near', deps())).rejects.toThrow('not a Solana address');
  });
});

describe('relaying a claim', () => {
  it('submits a claim to a NEAR account and one to Solana', async () => {
    const d = deps();
    expect(await relayClaim(claimA0, d)).toEqual({ status: 200, body: { txHash: 'tx1' } });
    expect(await relayClaim(claimB1, d)).toEqual({ status: 200, body: { txHash: 'tx1' } });
    expect(d.sent).toEqual([claimA0, claimB1]);
  });
  it('never spends gas on a claim the contract would refuse', async () => {
    const d = deps(new Set([`0:${A}`]));
    expect((await relayClaim({ ...claimA0, to: 'relay.test.near' }, deps())).body.error).toBe('bad signature');
    expect((await relayClaim({ ...claimA0, amount: (5n * N).toString() }, deps())).body.error).toBe("not in this epoch's allocation");
    expect((await relayClaim(claimA0, d)).status).toBe(409);
    expect((await relayClaim({ ...claimA0, proof: ['zz'] }, d)).body.error).toBe('bad proof');
    expect(d.sent).toEqual([]);
  });
});
