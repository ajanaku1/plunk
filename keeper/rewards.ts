/**
 * $PLUNK rewards (specs/002-solana-launch/spec.md, "$PLUNK rewards"): pure rules, no network.
 * Each holder earns from their LOWEST balance across an epoch's snapshots, so buying just before a
 * snapshot pays nothing; anyone missing from a snapshot had 0 then. The epoch's allocation goes to
 * NEAR as a Merkle root that contracts/launchpad/src/rewards.rs checks claims against.
 */
import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';

export type Snapshot = Map<string, bigint>;
export type Allocation = { addr: string; amount: bigint };
export type Tree = { root: string; leaves: Buffer[]; levels: Buffer[][] };

/** Lowest balance per holder over every snapshot, without the excluded accounts (pool, vault, Plunk). */
export function lowestBalances(snaps: Snapshot[], excluded: Set<string>): Map<string, bigint> {
  const low = new Map<string, bigint>();
  if (snaps.length === 0) return low;
  for (const addr of snaps[0].keys()) {
    if (excluded.has(addr)) continue;
    let min = snaps[0].get(addr) ?? 0n;
    for (const s of snaps) {
      const bal = s.get(addr) ?? 0n;
      if (bal < min) min = bal;
    }
    if (min > 0n) low.set(addr, min);
  }
  return low;
}

/** `total` split pro rata to lowest balances, rounded down; the dust stays in the fund. */
export function allocate(low: Map<string, bigint>, total: bigint): Allocation[] {
  const sum = [...low.values()].reduce((a, b) => a + b, 0n);
  if (sum === 0n) return [];
  return [...low].map(([addr, bal]) => ({ addr, amount: (total * bal) / sum })).filter((a) => a.amount > 0n);
}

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

/** sha256(0x00 ‖ epoch u64 LE ‖ ed25519 key ‖ amount u128 LE), as `leaf` in rewards.rs. */
export function leaf(epoch: number, addr: string, amount: bigint): Buffer {
  return sha256(Buffer.from([0]), le(BigInt(epoch), 8), new PublicKey(addr).toBytes(), le(amount, 16));
}

/** sha256(0x01 ‖ smaller ‖ larger), as `node` in rewards.rs. */
export function node(a: Buffer, b: Buffer): Buffer {
  return Buffer.compare(a, b) <= 0 ? sha256(Buffer.from([1]), a, b) : sha256(Buffer.from([1]), b, a);
}

/** Pairs up level by level; an odd one out moves up unchanged. */
export function tree(epoch: number, allocs: Allocation[]): Tree {
  const leaves = allocs.map((a) => leaf(epoch, a.addr, a.amount));
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const prev = levels[levels.length - 1];
    const next: Buffer[] = [];
    for (let i = 0; i < prev.length; i += 2) next.push(i + 1 < prev.length ? node(prev[i], prev[i + 1]) : prev[i]);
    levels.push(next);
  }
  const top = levels[levels.length - 1][0];
  return { root: top ? top.toString('hex') : '', leaves, levels };
}

/** Sibling hashes from leaf `index` up to the root, hex, as `claim_reward` takes them. */
export function proof(t: Tree, index: number): string[] {
  const out: string[] = [];
  for (let level = 0, i = index; level < t.levels.length - 1; level++, i = Math.floor(i / 2)) {
    const sibling = t.levels[level][i ^ 1];
    if (sibling) out.push(sibling.toString('hex'));
  }
  return out;
}

/** What the holder's Solana wallet signs; `to` is a NEAR account or "solana". Same as `claim_message`. */
export function claimMessage(contract: string, epoch: number, amount: bigint, to: string): string {
  return `plunk rewards on ${contract}: epoch ${epoch}, ${amount} yoctoNEAR to ${to}`;
}
