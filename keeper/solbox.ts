/**
 * Pure helpers for the Solana-box keeper (specs/002-solana-launch/spec.md, phase 2). No network here,
 * so every rule is unit-tested: what a box needs next, how NEAR coin amounts map to the SPL coin,
 * and who still has coins to receive.
 */
import { createHash } from 'node:crypto';

/** NEAR coins have 24 decimals; the SPL coin has 9 (the most Meteora and most wallets expect). */
export const NEAR_DECIMALS = 24;
export const SPL_DECIMALS = 9;
const SCALE = 10n ** BigInt(NEAR_DECIMALS - SPL_DECIMALS);
export const TOTAL_SUPPLY = 1_000_000_000n * 10n ** BigInt(SPL_DECIMALS);
/** Half the supply seeds the pool, matching POOL_COINS on NEAR (open.rs). */
export const POOL_COINS = TOTAL_SUPPLY / 2n;

export type SolStatus = 'Bidding' | 'Released' | 'Live' | 'Returned';
export type SolBox = { status: SolStatus; released: string; returned: string; mint: string | null; pool: string | null };
export type SolBidView = {
  bid: { id: number; budget: string; tokens: string; refund: string; coins_paid: boolean; refund_paid: boolean };
  sol_to: string | null;
};
export type Delivery = { bidId: number; to: string; amount: bigint };

/** A NEAR fill (24 decimals) as SPL units (9 decimals), rounded down; dust stays in the vault. */
export function toSpl(tokens: string | bigint): bigint {
  return BigInt(tokens) / SCALE;
}

/** What the keeper does next for a box: set up coin + pool + confirm, deliver coins, or nothing. */
export function nextStep(s: SolBox | null): 'setup' | 'deliver' | null {
  if (s?.status === 'Released') return 'setup';
  if (s?.status === 'Live') return 'deliver';
  return null;
}

/** Winners whose coins have not been delivered yet. A bid without a Solana address can't exist on a Solana box. */
export function pendingDeliveries(views: SolBidView[]): Delivery[] {
  return views
    .filter((v) => !v.bid.coins_paid && BigInt(v.bid.tokens) > 0n && v.sol_to)
    .map((v) => ({ bidId: v.bid.id, to: v.sol_to as string, amount: toSpl(v.bid.tokens) }))
    .filter((d) => d.amount > 0n);
}

/**
 * Bids whose NEAR refund nobody has claimed. A Solana-only bidder can't sign on NEAR, so the keeper
 * calls `claim_bid` for them (anyone may) and the contract routes the wNEAR to the keeper to send on.
 * Open: the unfilled part. Failed: the budget (or its share of a returned raise, at most the budget).
 */
export function pendingRefunds(phase: string, views: SolBidView[]): number[] {
  if (phase !== 'Open' && phase !== 'Failed') return [];
  return views
    .filter((v) => v.sol_to && !v.bid.refund_paid && BigInt(phase === 'Open' ? v.bid.refund : v.bid.budget) > 0n)
    .map((v) => v.bid.id);
}

export function chunks<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/**
 * A 32-byte seed for a box's mint or position keypair, derived from the vault secret. Re-runs get
 * the same addresses, so a job that stopped halfway finds what it already created.
 */
export function boxSeed(vaultSecret: Uint8Array, boxId: number, what: 'mint' | 'position'): Uint8Array {
  return createHash('sha256').update(vaultSecret).update(`plunk:${what}:${boxId}`).digest();
}

/** Meteora takes the fee in bps; Plunk boxes allow 0.5–3% (FEE_BPS in types.rs). */
export function poolFeeBps(feeBps: number): number {
  if (!Number.isInteger(feeBps) || feeBps < 50 || feeBps > 300) throw new Error(`fee ${feeBps} bps outside 50-300`);
  return feeBps;
}

/**
 * Each delivery transaction carries a memo naming the box and bids it paid. Before delivering, the
 * keeper reads the memos on the box's vault account, so a run that paid on Solana but stopped before
 * `mark_delivered` on NEAR never pays the same winner twice.
 */
export function deliveryMemo(boxId: number, bidIds: number[]): string {
  return `plunk:deliver:${boxId}:${bidIds.join(',')}`;
}

/** Bid ids already paid for `boxId`, from RPC memo strings (which come back as "[len] text; [len] text"). */
export function deliveredIds(boxId: number, memos: (string | null)[]): Set<number> {
  const out = new Set<number>();
  const re = new RegExp(`plunk:deliver:${boxId}:([0-9,]+)`, 'g');
  for (const memo of memos) {
    for (const m of (memo ?? '').matchAll(re)) for (const id of m[1].split(',')) if (id) out.add(Number(id));
  }
  return out;
}

/** The on-token metadata link: only a short https URL fits in a Solana transaction; anything else is left empty. */
export function metadataUri(image: string): string {
  return /^https:\/\/\S+$/.test(image) && image.length <= 200 ? image : '';
}
