/**
 * $PLUNK rewards, shared by the rewards page and its API route (specs/002-solana-launch, S6/S14).
 * The claim message must match `claim_message` in contracts/launchpad/src/rewards.rs exactly.
 */
export const TO_SOLANA = 'solana';

export type Claimable = { epoch: number; amount: string; proof: string[]; claimed: boolean };
export type ClaimRequest = { epoch: number; sol_addr: string; amount: string; proof: string[]; to: string | null; signature: string };

const ACCOUNT = /^(?=.{2,64}$)(([a-z\d]+[-_])*[a-z\d]+\.)*([a-z\d]+[-_])*[a-z\d]+$/;

/** A well-formed NEAR account id (named or implicit). */
export function validNearAccount(s: string): boolean {
  return ACCOUNT.test(s);
}

/** What the holder's Solana wallet signs; `to` is a NEAR account or "solana". */
export function claimMessage(contract: string, epoch: number, amount: string, to: string): string {
  return `plunk rewards on ${contract}: epoch ${epoch}, ${amount} yoctoNEAR to ${to}`;
}
