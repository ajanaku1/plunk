/**
 * Solana boxes (specs/002-solana-launch/spec.md): the auction runs on NEAR, the coin lives on Solana.
 * Mirrors contracts/launchpad/src/solana.rs so the app sends what the contract accepts.
 */
import { PublicKey } from '@solana/web3.js';
import type { Bid } from '@/lib/launchpad';

export type SolStatus = 'Bidding' | 'Released' | 'Live' | 'Returned';

/** `get_sol_box`: null for a NEAR box. */
export type SolBox = { status: SolStatus; released: string; returned: string; mint: string | null; pool: string | null };

/** A Solana address is the base58 of a 32-byte ed25519 public key. */
export function validSolAddress(s: string): boolean {
  if (s.length < 32 || s.length > 44) return false;
  try {
    return new PublicKey(s).toBytes().length === 32;
  } catch {
    return false;
  }
}

/**
 * The NEAR implicit account of the same key. A Solana-only bidder bids with this as recipient, so
 * their bids, late credits and refunds stay their own without them needing a NEAR account.
 */
export function implicitOf(addr: string): string {
  return Array.from(new PublicKey(addr).toBytes(), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `get_sol_bids`: each bid with the Solana address its coins go to. */
export type SolBidView = { bid: Bid; sol_to: string | null };

/** What one Solana address won in a box, and how much of it the keeper has already sent. */
export function deliveriesFor(rows: SolBidView[], addr: string): { won: bigint; sent: bigint } {
  return rows
    .filter((r) => r.sol_to === addr)
    .reduce((t, { bid }) => ({ won: t.won + BigInt(bid.tokens), sent: bid.coins_paid ? t.sent + BigInt(bid.tokens) : t.sent }), { won: 0n, sent: 0n });
}
