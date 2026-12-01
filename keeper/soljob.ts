/**
 * Solana-box keeper (specs/002-solana-launch/spec.md, phase 2). For each Solana box:
 *   Released -> make the coin, make and lock the pool, `confirm_solana` on NEAR.
 *   Live     -> pay winners their coins on Solana, `mark_delivered` on NEAR.
 * Env: NEAR_NETWORK, LAUNCHPAD_ID, SOL_KEEPER_ACCOUNT, SOL_KEEPER_KEY (NEAR function-call key for
 * confirm_solana + mark_delivered), SOLANA_RPC, SOL_VAULT_KEY (JSON byte array), SOL_QUOTE_MINT.
 * Keys live in GitHub Actions secrets, never in the repo.
 */
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { Account, JsonRpcProvider } from 'near-api-js';
import { boxMint, deliver, ensureCoin, ensurePool } from './solana.ts';
import { nextStep, pendingDeliveries, type SolBidView, type SolBox } from './solbox.ts';

type KeyPairString = `ed25519:${string}`;
type BoxView = { id: number; fee_bps: number; bid_count: number; meta: { name: string; ticker: string; image: string } };
type Ctx = { rpc: JsonRpcProvider; near: Account; launchpad: string; conn: Connection; vault: Keypair; quoteMint: PublicKey };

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

/**
 * The USDC this box's raise became on Solana. The 1Click leg is not built yet (D6): only a devnet
 * run may stand in an amount, through SOL_STUB_QUOTE_UNITS.
 */
function quoteFor(boxId: number): bigint {
  const stub = process.env.SOL_STUB_QUOTE_UNITS;
  if (!stub) throw new Error(`box ${boxId}: the 1Click swap to USDC is not built yet (spec D6)`);
  return BigInt(stub);
}

async function setup(c: Ctx, box: BoxView): Promise<void> {
  await ensureCoin(c.conn, c.vault, box.id, box.meta);
  const { mint, pool } = await ensurePool(c.conn, c.vault, box.id, { mint: c.quoteMint, amount: quoteFor(box.id) }, box.fee_bps);
  const args = { box_id: box.id, mint: mint.toBase58(), pool: pool.toBase58() };
  await c.near.callFunction({ contractId: c.launchpad, methodName: 'confirm_solana', args, gas: GAS });
  console.log(`box ${box.id}: coin ${args.mint}, locked pool ${args.pool}`);
}

async function deliverBox(c: Ctx, box: BoxView): Promise<void> {
  const views: SolBidView[] = [];
  for (let from = 0; from < box.bid_count; from += PAGE) views.push(...(await view<SolBidView[]>(c, 'get_sol_bids', { box_id: box.id, from, limit: PAGE })));
  const owed = pendingDeliveries(views);
  if (owed.length === 0) return;
  const paid = await deliver(c.conn, c.vault, box.id, boxMint(c.vault, box.id).publicKey, owed);
  await c.near.callFunction({ contractId: c.launchpad, methodName: 'mark_delivered', args: { box_id: box.id, bid_ids: paid }, gas: GAS });
  console.log(`box ${box.id}: delivered to ${paid.length} winner(s)`);
}

async function main(): Promise<void> {
  const url = RPC[env('NEAR_NETWORK')];
  if (!url) throw new Error('NEAR_NETWORK must be testnet or mainnet');
  const rpc = new JsonRpcProvider({ url });
  const c: Ctx = {
    rpc, launchpad: env('LAUNCHPAD_ID'),
    near: new Account(env('SOL_KEEPER_ACCOUNT'), rpc, env('SOL_KEEPER_KEY') as KeyPairString),
    conn: new Connection(env('SOLANA_RPC'), 'confirmed'),
    vault: Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env('SOL_VAULT_KEY')) as number[])),
    quoteMint: new PublicKey(env('SOL_QUOTE_MINT')),
  };
  let failed = 0;
  for (const { box, sol } of await solBoxes(c)) {
    const step = nextStep(sol);
    try {
      if (step === 'setup') await setup(c, box);
      if (step === 'deliver') await deliverBox(c, box);
    } catch (e) {
      failed += 1;
      console.error(`box ${box.id} (${step}) failed:`, e instanceof Error ? e.message : e);
    }
  }
  if (failed > 0) process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
