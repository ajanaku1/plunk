/**
 * Solana-box keeper (specs/002-solana-launch/spec.md, phase 2). For each Solana box:
 *   Released -> make the coin, make and lock the pool, `confirm_solana` on NEAR.
 *   Live     -> pay winners their coins on Solana, `mark_delivered` on NEAR.
 *   Open/Failed -> `claim_bid` each Solana bidder's unclaimed refund (they can't sign on NEAR).
 * Then sends each Solana bidder's refund on as NEAR on Solana. Both 1Click legs run on mainnet only
 * (1Click has no testnet); elsewhere the raise uses SOL_STUB_QUOTE_UNITS and payouts wait.
 * Env: NEAR_NETWORK, LAUNCHPAD_ID, SOL_KEEPER_ACCOUNT, SOL_KEEPER_KEY (a full-access key: the
 * account receives wNEAR and attaches deposits to send it on; it should hold nothing else),
 * SOLANA_RPC, SOL_VAULT_KEY (JSON byte array), SOL_QUOTE_MINT (Solana USDC on mainnet).
 * Keys live in GitHub Actions secrets, never in the repo.
 */
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { Account, JsonRpcProvider } from 'near-api-js';
import { type FwdCtx, runForward } from './forward.ts';
import { MIN_PAYOUT, SOL_USDC, SOL_WNEAR } from './oneclick.ts';
import { boxMint, deliver, ensureCoin, ensurePool } from './solana.ts';
import { nextStep, pendingDeliveries, pendingRefunds, type SolBidView, type SolBox } from './solbox.ts';

type KeyPairString = `ed25519:${string}`;
type BoxView = { id: number; phase: string; fee_bps: number; bid_count: number; meta: { name: string; ticker: string; image: string } };
type Ctx = FwdCtx & { conn: Connection; vault: Keypair; quoteMint: PublicKey; live: boolean };
type Payout = { id: number; sol_to: string; amount: string };

const RPC: Record<string, string> = { testnet: 'https://test.rpc.fastnear.com', mainnet: 'https://free.rpc.fastnear.com' };
const PAGE = 50;
const GAS = 100_000_000_000_000n;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

async function view<T>(c: Ctx, method: string, args: Record<string, unknown>): Promise<T> {
  return (await c.rpc.callFunction({ contractId: c.launchpad, method, args })) as T;
}

async function solBoxes(c: Ctx): Promise<{ box: BoxView; sol: SolBox }[]> {
  const out: { box: BoxView; sol: SolBox }[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = (await view<BoxView[]>(c, 'list_boxes', { from, limit: PAGE })) ?? [];
    for (const box of page) {
      const sol = await view<SolBox | null>(c, 'get_sol_box', { box_id: box.id });
      if (sol) out.push({ box, sol });
    }
    if (page.length < PAGE) return out;
  }
}

/** The USDC this box's raise became on Solana, or null while 1Click is still working on it. */
async function quoteFor(c: Ctx, box: BoxView, sol: SolBox): Promise<bigint | null> {
  if (!c.live) {
    const stub = process.env.SOL_STUB_QUOTE_UNITS;
    if (!stub) throw new Error(`box ${box.id}: 1Click runs on mainnet only; set SOL_STUB_QUOTE_UNITS to stand in`);
    return BigInt(stub);
  }
  const job = { id: `box:${box.id}`, amount: BigInt(sol.released), asset: SOL_USDC, recipient: c.vault.publicKey.toBase58() };
  const out = await runForward(c, job, Date.now());
  return out === null ? null : BigInt(out);
}

async function setup(c: Ctx, box: BoxView, sol: SolBox): Promise<void> {
  const amount = await quoteFor(c, box, sol);
  if (amount === null) return;
  await ensureCoin(c.conn, c.vault, box.id, box.meta);
  const { mint, pool } = await ensurePool(c.conn, c.vault, box.id, { mint: c.quoteMint, amount }, box.fee_bps);
  const args = { box_id: box.id, mint: mint.toBase58(), pool: pool.toBase58() };
  await c.near.callFunction({ contractId: c.launchpad, methodName: 'confirm_solana', args, gas: GAS });
  console.log(`box ${box.id}: coin ${args.mint}, locked pool ${args.pool}`);
}

async function solBids(c: Ctx, box: BoxView): Promise<SolBidView[]> {
  const views: SolBidView[] = [];
  for (let from = 0; from < box.bid_count; from += PAGE) views.push(...(await view<SolBidView[]>(c, 'get_sol_bids', { box_id: box.id, from, limit: PAGE })));
  return views;
}

async function deliverBox(c: Ctx, box: BoxView, views: SolBidView[]): Promise<void> {
  const owed = pendingDeliveries(views);
  if (owed.length === 0) return;
  const paid = await deliver(c.conn, c.vault, box.id, boxMint(c.vault, box.id).publicKey, owed);
  await c.near.callFunction({ contractId: c.launchpad, methodName: 'mark_delivered', args: { box_id: box.id, bid_ids: paid }, gas: GAS });
  console.log(`box ${box.id}: delivered to ${paid.length} winner(s)`);
}

/** Claims each unclaimed Solana refund; the launchpad sends the wNEAR to the keeper. Returns how many failed. */
async function claimRefunds(c: Ctx, box: BoxView, views: SolBidView[]): Promise<number> {
  let failed = 0;
  for (const bid_id of pendingRefunds(box.phase, views)) {
    failed += await attempt(`box ${box.id} bid ${bid_id} refund`, async () => {
      await c.near.callFunction({ contractId: c.launchpad, methodName: 'claim_bid', args: { box_id: box.id, bid_id }, gas: GAS });
      console.log(`box ${box.id}: claimed bid ${bid_id}'s refund for Solana`);
    });
  }
  return failed;
}

/** Sends Solana bidders' refunds on through 1Click as NEAR on Solana. Returns how many failed. */
async function forwardPayouts(c: Ctx): Promise<number> {
  let failed = 0;
  for (let from = 0; ; from += PAGE) {
    const page = await view<Payout[]>(c, 'get_sol_payouts', { from, limit: PAGE });
    for (const p of page) {
      if (BigInt(p.amount) < MIN_PAYOUT) {
        console.log(`out:${p.id}: ${p.amount} yocto is under the 0.1 NEAR minimum; held for the owner`);
        continue;
      }
      try {
        await runForward(c, { id: `out:${p.id}`, amount: BigInt(p.amount), asset: SOL_WNEAR, recipient: p.sol_to }, Date.now());
      } catch (e) {
        failed += 1;
        console.error(`out:${p.id} failed:`, e instanceof Error ? e.message : e);
      }
    }
    if (page.length < PAGE) return failed;
  }
}

/** Runs one step; logs and counts a failure instead of stopping the job. */
async function attempt(label: string, step: () => Promise<number | void>): Promise<number> {
  try {
    return (await step()) ?? 0;
  } catch (e) {
    console.error(`${label} failed:`, e instanceof Error ? e.message : e);
    return 1;
  }
}

/** One box's keeper work; a failed setup or delivery doesn't hold back refunds. Returns how many steps failed. */
async function runBox(c: Ctx, box: BoxView, sol: SolBox): Promise<number> {
  const step = nextStep(sol);
  let failed = step === 'setup' ? await attempt(`box ${box.id} (setup)`, () => setup(c, box, sol)) : 0;
  if (box.phase !== 'Open' && box.phase !== 'Failed') return failed;
  let views: SolBidView[] = [];
  failed += await attempt(`box ${box.id} (read bids)`, async () => {
    views = await solBids(c, box);
  });
  if (step === 'deliver') failed += await attempt(`box ${box.id} (deliver)`, () => deliverBox(c, box, views));
  return failed + (await claimRefunds(c, box, views));
}

async function main(): Promise<void> {
  const url = RPC[env('NEAR_NETWORK')];
  if (!url) throw new Error('NEAR_NETWORK must be testnet or mainnet');
  const rpc = new JsonRpcProvider({ url });
  const launchpad = env('LAUNCHPAD_ID');
  const { wnear } = (await rpc.callFunction({ contractId: launchpad, method: 'get_config', args: {} })) as { wnear: string };
  const c: Ctx = {
    rpc, launchpad, wnear, live: env('NEAR_NETWORK') === 'mainnet',
    near: new Account(env('SOL_KEEPER_ACCOUNT'), rpc, env('SOL_KEEPER_KEY') as KeyPairString),
    conn: new Connection(env('SOLANA_RPC'), 'confirmed'),
    vault: Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env('SOL_VAULT_KEY')) as number[])),
    quoteMint: new PublicKey(env('SOL_QUOTE_MINT')),
  };
  let failed = 0;
  for (const { box, sol } of await solBoxes(c)) failed += await runBox(c, box, sol);
  failed += c.live ? await forwardPayouts(c) : 0;
  if (failed > 0) process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
