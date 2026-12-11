/**
 * Server only: rebuilds an epoch's allocation and Merkle tree from what the launchpad stores (the
 * holders' lowest balances and the epoch total), exactly as keeper/rewards.ts builds it and
 * contracts/launchpad/src/rewards.rs checks it. handler.test.ts pins the same roots.
 */
import { createHash } from 'node:crypto';
import { unbase58 } from '@/lib/solwallet';

function sha256(...parts: Uint8Array[]): Buffer {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest();
}

function le(n: bigint, bytes: number): Buffer {
  const b = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i++) b[i] = Number((n >> BigInt(8 * i)) & 0xffn);
  return b;
}

export function leaf(epoch: number, addr: string, amount: bigint): Buffer {
  return sha256(Buffer.from([0]), le(BigInt(epoch), 8), unbase58(addr), le(amount, 16));
}

export function node(a: Buffer, b: Buffer): Buffer {
  return Buffer.compare(a, b) <= 0 ? sha256(Buffer.from([1]), a, b) : sha256(Buffer.from([1]), b, a);
}

/** The keeper's split: the epoch total pro rata to lowest balances, rounded down, zeros dropped. */
export function allocate(holders: [string, string][], total: bigint): { addr: string; amount: bigint }[] {
  const sum = holders.reduce((s, [, b]) => s + BigInt(b), 0n);
  if (sum === 0n) return [];
  return holders.map(([addr, b]) => ({ addr, amount: (total * BigInt(b)) / sum })).filter((a) => a.amount > 0n);
}

/** The root and, for leaf `index`, the sibling hashes up to it. An odd one out moves up unchanged. */
export function rootAndProof(leaves: Buffer[], index: number): { root: string; proof: string[] } {
  const proof: string[] = [];
  let level = leaves;
  for (let i = index; level.length > 1; i = Math.floor(i / 2)) {
    if (level[i ^ 1]) proof.push(level[i ^ 1].toString('hex'));
    const next: Buffer[] = [];
    for (let j = 0; j < level.length; j += 2) next.push(j + 1 < level.length ? node(level[j], level[j + 1]) : level[j]);
    level = next;
  }
  return { root: level[0]?.toString('hex') ?? '', proof };
}

/** Whether `proof` leads from this claim's leaf to `root`. */
export function proves(epoch: number, addr: string, amount: bigint, proof: string[], root: string): boolean {
  return proof.reduce((h, p) => node(h, Buffer.from(p, 'hex')), leaf(epoch, addr, amount)).toString('hex') === root;
}
