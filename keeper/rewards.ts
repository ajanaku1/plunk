/**
 * $PLUNK rewards (specs/002-solana-launch/spec.md, "$PLUNK rewards"): pure rules, no network.
 * The contract keeps each holder's lowest balance across an epoch's snapshots (snapshots.rs); the
 * keeper splits the epoch's NEAR pro rata to those and posts the allocation as a Merkle root that
 * contracts/launchpad/src/rewards.rs checks claims against.
 */
import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';

export type Allocation = { addr: string; amount: bigint };
export type Tree = { root: string; leaves: Buffer[]; levels: Buffer[][] };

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

export const EPOCH_NS = 12n * 3600n * 10n ** 9n;
/** Snapshots an epoch must have before it closes; the hourly job forces them near the end if luck didn't. */
export const MIN_SNAPSHOTS = 3;
const HOUR_NS = 3600n * 10n ** 9n;

/**
 * What the hourly rewards job does (owner, 2026-12-03: hourly cron, random skip). The first snapshot
 * opens the epoch; after that about one hour in three snapshots, so nobody knows which hours count.
 * Once 12 hours have passed with enough snapshots, the epoch closes.
 */
export function rewardStep(s: { count: number; started_at: number | bigint }, nowNs: bigint, roll: number): 'snapshot' | 'close' | 'wait' {
  if (s.count === 0) return 'snapshot';
  const elapsed = nowNs - BigInt(s.started_at);
  if (elapsed >= EPOCH_NS) return s.count >= MIN_SNAPSHOTS ? 'close' : 'snapshot';
  const hoursLeft = Number((EPOCH_NS - elapsed) / HOUR_NS);
  if (MIN_SNAPSHOTS - s.count >= hoursLeft) return 'snapshot';
  return roll < 1 / 3 ? 'snapshot' : 'wait';
}
