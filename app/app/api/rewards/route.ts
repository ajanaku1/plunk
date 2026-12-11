/**
 * $PLUNK rewards: GET ?addr=<Solana address> lists that wallet's rewards with proofs; POST relays a
 * holder-signed claim (S14). The relayer is a small dedicated NEAR account whose key the owner sets
 * in the server env (RELAYER_ACCOUNT, RELAYER_KEY); it only ever pays gas.
 */
import { Account, actions, JsonRpcProvider } from 'near-api-js';
import { NextResponse } from 'next/server';
import { launchpadId, networkId, rpcUrls } from '@/config';
import { makeRpc } from '@/lib/rpc';
import type { ClaimRequest } from '@/lib/rewards';
import { type Deps, type Epoch, findClaims, relayClaim } from './handler';

export const dynamic = 'force-dynamic';

type KeyPairString = `ed25519:${string}`;
const rpc = makeRpc(rpcUrls[networkId]);
const PAGE = 50;
const GAS = 300_000_000_000_000n;

function view<T>(method: string, args: Record<string, unknown>): Promise<T> {
  return rpc.callFunction({ contractId: launchpadId, method, args }) as Promise<T>;
}

async function holders(epoch: number): Promise<[string, string][]> {
  const { holders: count } = await view<{ holders: number }>('get_snapshots', { epoch });
  const out: [string, string][] = [];
  for (let from = 0; from < count; from += PAGE) out.push(...(await view<[string, string][]>('get_reward_holders', { epoch, from, limit: PAGE })));
  return out;
}

async function submit(c: ClaimRequest): Promise<string> {
  const id = process.env.RELAYER_ACCOUNT, key = process.env.RELAYER_KEY;
  if (!id || !key) throw new Error('relayer not set up');
  const relayer = new Account(id, new JsonRpcProvider({ url: rpcUrls[networkId][0] }), key as KeyPairString);
  const call = actions.functionCall('claim_reward', c, GAS, 0n);
  const out = await relayer.signAndSendTransaction({ receiverId: launchpadId, actions: [call], waitUntil: 'EXECUTED_OPTIMISTIC' });
  return out.transaction.hash;
}

const deps: Deps = {
  launchpadId,
  nextEpoch: () => view<number>('get_next_reward_epoch', {}),
  epoch: (n) => view<Epoch | null>('get_reward_epoch', { epoch: n }),
  holders,
  claimed: (n, addr) => view<boolean>('reward_claimed', { epoch: n, sol_addr: addr }),
  submit,
};

export async function GET(req: Request): Promise<NextResponse> {
  const addr = new URL(req.url).searchParams.get('addr') ?? '';
  try {
    return NextResponse.json({ claims: await findClaims(addr, deps) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'lookup failed';
    return NextResponse.json({ error: msg }, { status: msg === 'not a Solana address' ? 400 : 502 });
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const raw = await req.json().catch(() => null);
  try {
    const reply = await relayClaim(raw, deps);
    return NextResponse.json(reply.body, { status: reply.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'relay failed' }, { status: 502 });
  }
}
