/**
 * $PLUNK reward claims (specs/002-solana-launch, S6/S14). GET finds a Solana wallet's rewards and
 * proofs from what the launchpad stores; POST relays a holder-signed claim with Plunk's relayer
 * account. Everything the contract would reject is checked first, for free, so the relayer never
 * pays gas for a bad claim. Pure: the route passes the chain in as `Deps`.
 */
import { verify } from 'node:crypto';
import { validSolAddress } from '@/lib/solana';
import { unbase58 } from '@/lib/solwallet';
import { type Claimable, claimMessage, type ClaimRequest, TO_SOLANA } from '@/lib/rewards';
import { allocate, leaf, proves, rootAndProof } from './merkle';

export type Epoch = { root: string; total: string; claimed: string };
export type Deps = {
  launchpadId: string;
  nextEpoch: () => Promise<number>;
  epoch: (n: number) => Promise<Epoch | null>;
  holders: (n: number) => Promise<[string, string][]>;
  claimed: (n: number, addr: string) => Promise<boolean>;
  submit: (c: ClaimRequest) => Promise<string>;
};
export type Reply = { status: number; body: Record<string, unknown> };

/** Rewards stay claimable on chain forever; the page looks back this many epochs (30 days). */
const LOOKBACK = 60;
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const ACCOUNT = /^(?=.{2,64}$)(([a-z\d]+[-_])*[a-z\d]+\.)*([a-z\d]+[-_])*[a-z\d]+$/;

export async function findClaims(addr: string, d: Deps): Promise<Claimable[]> {
  if (!validSolAddress(addr)) throw new Error('not a Solana address');
  const out: Claimable[] = [];
  const next = await d.nextEpoch();
  for (let n = Math.max(0, next - LOOKBACK); n < next; n++) {
    const ep = await d.epoch(n);
    if (!ep) continue;
    const allocs = allocate(await d.holders(n), BigInt(ep.total));
    const i = allocs.findIndex((a) => a.addr === addr);
    if (i < 0) continue;
    const { root, proof } = rootAndProof(allocs.map((a) => leaf(n, a.addr, a.amount)), i);
    if (root !== ep.root) continue; // not the posted allocation; nothing this proof could claim
    out.push({ epoch: n, amount: allocs[i].amount.toString(), proof, claimed: await d.claimed(n, addr) });
  }
  return out;
}

function parse(raw: unknown): ClaimRequest | string {
  const r = raw as Partial<ClaimRequest> | null;
  if (!r || !Number.isInteger(r.epoch) || (r.epoch ?? -1) < 0) return 'epoch';
  if (typeof r.sol_addr !== 'string' || !validSolAddress(r.sol_addr)) return 'sol_addr';
  if (typeof r.amount !== 'string' || !/^[1-9]\d{0,38}$/.test(r.amount)) return 'amount';
  if (!Array.isArray(r.proof) || r.proof.length > 32 || !r.proof.every((p) => typeof p === 'string' && /^[0-9a-f]{64}$/.test(p))) return 'proof';
  if (r.to !== null && (typeof r.to !== 'string' || !ACCOUNT.test(r.to))) return 'to';
  if (typeof r.signature !== 'string' || r.signature.length > 100) return 'signature';
  return r as ClaimRequest;
}

function signedBy(c: ClaimRequest, contract: string): boolean {
  try {
    const key = { key: Buffer.concat([ED25519_SPKI, unbase58(c.sol_addr)]), format: 'der' as const, type: 'spki' as const };
    const msg = claimMessage(contract, c.epoch, c.amount, c.to ?? TO_SOLANA);
    return verify(null, Buffer.from(msg), key, unbase58(c.signature));
  } catch {
    return false;
  }
}

export async function relayClaim(raw: unknown, d: Deps): Promise<Reply> {
  const c = parse(raw);
  if (typeof c === 'string') return { status: 400, body: { error: `bad ${c}` } };
  const ep = await d.epoch(c.epoch);
  if (!ep || !proves(c.epoch, c.sol_addr, BigInt(c.amount), c.proof, ep.root)) return { status: 400, body: { error: "not in this epoch's allocation" } };
  if (!signedBy(c, d.launchpadId)) return { status: 400, body: { error: 'bad signature' } };
  if (await d.claimed(c.epoch, c.sol_addr)) return { status: 409, body: { error: 'already claimed' } };
  return { status: 200, body: { txHash: await d.submit(c) } };
}
