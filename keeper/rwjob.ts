/**
 * $PLUNK rewards job, hourly (specs/002-solana-launch/spec.md, "$PLUNK rewards"; owner 2026-12-03).
 * Snapshots $PLUNK holders' balances onto the launchpad at unannounced hours, and after 12 hours
 * splits the rewards fund pro rata to each holder's lowest balance and posts the Merkle root. The
 * stored balances are the published list: anyone can rebuild the root from `get_reward_holders`.
 * Env: NEAR_NETWORK, LAUNCHPAD_ID, SOL_KEEPER_ACCOUNT, SOL_KEEPER_KEY, SOLANA_RPC, SOL_VAULT_KEY,
 * PLUNK_MINT ($PLUNK's SPL mint), PLUNK_EXCLUDE (optional, comma-separated owners that never earn).
 */
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { Connection, Keypair, type ParsedAccountData, PublicKey } from '@solana/web3.js';
import { Account, JsonRpcProvider } from 'near-api-js';
import { allocate, rewardStep, tree } from './rewards.ts';

type KeyPairString = `ed25519:${string}`;
type Ctx = { rpc: JsonRpcProvider; near: Account; launchpad: string; conn: Connection; mint: PublicKey; excluded: Set<string> };

const RPC: Record<string, string> = { testnet: 'https://test.rpc.fastnear.com', mainnet: 'https://free.rpc.fastnear.com' };
const GAS = 300_000_000_000_000n;
const PAGE = 40;
const ZERO_ROOT = '00'.repeat(32);

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

async function view<T>(c: Ctx, method: string, args: Record<string, unknown>): Promise<T> {
  return (await c.rpc.callFunction({ contractId: c.launchpad, method, args })) as T;
}

async function call(c: Ctx, methodName: string, args: Record<string, unknown>): Promise<void> {
  await c.near.callFunction({ contractId: c.launchpad, methodName, args, gas: GAS });
}

/** $PLUNK balance per wallet owner. Program-owned accounts (the Meteora pool and other PDAs) and excluded owners never earn. */
async function balances(c: Ctx): Promise<Map<string, bigint>> {
  const accounts = await c.conn.getParsedProgramAccounts(TOKEN_2022_PROGRAM_ID, { filters: [{ memcmp: { offset: 0, bytes: c.mint.toBase58() } }] });
  const out = new Map<string, bigint>();
  for (const { account } of accounts) {
    const info = (account.data as ParsedAccountData).parsed?.info as { owner: string; tokenAmount: { amount: string } } | undefined;
    if (!info || c.excluded.has(info.owner) || !PublicKey.isOnCurve(new PublicKey(info.owner).toBytes())) continue;
    const amount = BigInt(info.tokenAmount.amount);
    if (amount > 0n) out.set(info.owner, (out.get(info.owner) ?? 0n) + amount);
  }
  return out;
}

async function snapshot(c: Ctx, epoch: number): Promise<void> {
  const rows = [...(await balances(c))].map(([addr, bal]) => [addr, bal.toString()]);
  await call(c, 'begin_snapshot', { epoch });
  for (let i = 0; i < rows.length; i += PAGE) await call(c, 'record_balances', { epoch, balances: rows.slice(i, i + PAGE) });
  console.log(`epoch ${epoch}: snapshot of ${rows.length} holder(s)`);
}

async function close(c: Ctx, epoch: number, holderCount: number): Promise<void> {
  const low = new Map<string, bigint>();
  for (let from = 0; from < holderCount; from += PAGE) {
    for (const [addr, bal] of await view<[string, string][]>(c, 'get_reward_holders', { epoch, from, limit: PAGE })) low.set(addr, BigInt(bal));
  }
  const fund = BigInt(await view<string>(c, 'get_rewards_fund', {}));
  const allocs = allocate(low, fund);
  // The epoch takes the whole fund, so anyone can rebuild the allocation from the stored balances and this total.
  const total = allocs.length > 0 ? fund : 0n;
  await call(c, 'post_reward_epoch', { epoch, root: tree(epoch, allocs).root || ZERO_ROOT, total: total.toString() });
  console.log(`epoch ${epoch}: posted ${total} yoctoNEAR to ${allocs.length} holder(s)`);
}

async function main(): Promise<void> {
  const url = RPC[env('NEAR_NETWORK')];
  if (!url) throw new Error('NEAR_NETWORK must be testnet or mainnet');
  const rpc = new JsonRpcProvider({ url });
  const vault = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env('SOL_VAULT_KEY')) as number[]));
  const extra = (process.env.PLUNK_EXCLUDE ?? '').split(',').filter(Boolean);
  const c: Ctx = {
    rpc, launchpad: env('LAUNCHPAD_ID'),
    near: new Account(env('SOL_KEEPER_ACCOUNT'), rpc, env('SOL_KEEPER_KEY') as KeyPairString),
    conn: new Connection(env('SOLANA_RPC'), 'confirmed'),
    mint: new PublicKey(env('PLUNK_MINT')),
    excluded: new Set([vault.publicKey.toBase58(), ...extra]),
  };
  const epoch = await view<number>(c, 'get_next_reward_epoch', {});
  const s = await view<{ count: number; holders: number; started_at: number }>(c, 'get_snapshots', { epoch });
  const step = rewardStep(s, BigInt(Date.now()) * 1_000_000n, Math.random());
  if (step === 'snapshot') await snapshot(c, epoch);
  if (step === 'close') await close(c, epoch, s.holders);
  if (step === 'wait') console.log(`epoch ${epoch}: no snapshot this hour`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
