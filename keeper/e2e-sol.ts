/**
 * Chain steps for the phase 3 browser check (specs/002-solana-launch, app/e2e/solana-bid.spec.ts),
 * on NEAR testnet + Solana devnet with 1Click stood in (D6). Each step prints one JSON line.
 *   create                       a Solana box from the stand-in account -> {boxId}
 *   fund <addr> <lamports>       devnet SOL from the vault to a test bidder
 *   standin <boxId> <yocto> <msg>  what 1Click would do: wNEAR into the launchpad with the app's bid msg
 *   settle <boxId>               wait for close, open, run the Solana keeper until the winner is paid
 *   coins <boxId> <owner>        the box coin balance of a Solana address
 *   refundrun                    a Solana box bid under its minimum fails; the keeper claims the refund
 * Env: E2E_KEYS (default ~/.config/plunk-testnet) holding oneclick-stub.key, solkeeper.key and
 * devnet-vault.json; testnet burn keys only, never in the repo.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createMint, getAccount, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { Connection, Keypair, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction } from '@solana/web3.js';
import { Account, actions, JsonRpcProvider } from 'near-api-js';
import { boxMint } from './solana.ts';
import { boxSeed, type SolBidView, type SolBox } from './solbox.ts';

type KeyPairString = `ed25519:${string}`;
const KEYS = process.env.E2E_KEYS ?? `${homedir()}/.config/plunk-testnet`;
const LAUNCHPAD = 'plunk.testnet';
const WNEAR = 'wrap.testnet';
const STUB = 'plunk-1click-stub.testnet';
const KEEPER = 'plunk-solkeeper.testnet';
const SOLANA_RPC = 'https://api.devnet.solana.com';
const QUOTE_UNITS = 100_000_000n; // 100 test USDC stand in for the raise (keeper SOL_STUB_QUOTE_UNITS)
const GAS = 100_000_000_000_000n;
const NEAR = 10n ** 24n;

const rpc = new JsonRpcProvider({ url: 'https://test.rpc.fastnear.com' });
const conn = new Connection(SOLANA_RPC, 'confirmed');
const key = (f: string) => readFileSync(`${KEYS}/${f}`, 'utf8').trim();
const vault = () => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(key('devnet-vault.json')) as number[]));
const stub = () => new Account(STUB, rpc, key('oneclick-stub.key') as KeyPairString);
const view = async <T>(method: string, args: Record<string, unknown>) => (await rpc.callFunction({ contractId: LAUNCHPAD, method, args })) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The vault's test USDC mint (same derivation as devnet-run.ts), topped up to one raise. */
async function testUsdc(v: Keypair): Promise<PublicKey> {
  const kp = Keypair.fromSeed(boxSeed(v.secretKey, 0, 'mint').map((b) => b ^ 0xff));
  if (!(await conn.getAccountInfo(kp.publicKey))) await createMint(conn, v, v.publicKey, null, 6, kp);
  const ata = await getOrCreateAssociatedTokenAccount(conn, v, kp.publicKey, v.publicKey);
  if (ata.amount < QUOTE_UNITS) await mintTo(conn, v, kp.publicKey, ata.address, v, QUOTE_UNITS);
  return kp.publicKey;
}

async function create(): Promise<unknown> {
  const ticker = `e2e${Date.now().toString(36).slice(-6)}`;
  const args = { meta: { name: 'Solana e2e', ticker, image: '', description: 'phase 3 browser check' }, room_secs: 360, min_raise: NEAR.toString(), fee_bps: 100, split: null, tax_window_secs: 86_400, solana_share_bps: 0 };
  const r = await stub().callFunction({ contractId: LAUNCHPAD, methodName: 'create_solana_box', args: { args }, gas: GAS, deposit: NEAR / 2n });
  return { boxId: Number(r) };
}

async function fund(addr: string, lamports: string): Promise<unknown> {
  const v = vault();
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: v.publicKey, toPubkey: new PublicKey(addr), lamports: BigInt(lamports) }));
  return { sig: await sendAndConfirmTransaction(conn, tx, [v]) };
}

async function standin(boxId: string, yocto: string, msg: string): Promise<unknown> {
  const s = stub();
  await s.signAndSendTransaction({
    receiverId: WNEAR,
    actions: [
      actions.functionCall('near_deposit', {}, GAS / 4n, BigInt(yocto)),
      actions.functionCall('ft_transfer_call', { receiver_id: LAUNCHPAD, amount: yocto, msg }, GAS * 2n, 1n),
    ],
  });
  return { boxId: Number(boxId), totals: await view('get_public_totals', { box_id: Number(boxId) }) };
}

function runKeeper(quoteMint: PublicKey): void {
  const env = {
    ...process.env, NEAR_NETWORK: 'testnet', LAUNCHPAD_ID: LAUNCHPAD, SOL_KEEPER_ACCOUNT: KEEPER, SOL_KEEPER_KEY: key('solkeeper.key'),
    SOLANA_RPC, SOL_VAULT_KEY: key('devnet-vault.json'), SOL_QUOTE_MINT: quoteMint.toBase58(), SOL_STUB_QUOTE_UNITS: QUOTE_UNITS.toString(),
  };
  execFileSync('node', ['soljob.ts'], { cwd: import.meta.dirname, env, stdio: ['ignore', 'inherit', 'inherit'] });
}

/** Waits for the box to close and opens it (Open, or Failed under its minimum). */
async function openWhenClosed(id: number): Promise<void> {
  const { reveal_end } = await view<{ reveal_end: number }>('get_public_totals', { box_id: id });
  while (Date.now() * 1e6 < reveal_end + 5e9) await sleep(5_000);
  // block time can trail this clock: retry `open` ("reveal not over") while the box is still bidding
  for (let i = 0; (await view<{ phase: string }>('get_box', { id })).phase === 'Bidding'; i++) {
    try {
      await stub().callFunction({ contractId: LAUNCHPAD, methodName: 'open', args: { box_id: id }, gas: GAS * 3n });
    } catch (e) {
      if (i >= 5) throw e;
      await sleep(10_000);
    }
  }
}

async function settle(boxId: string): Promise<unknown> {
  const id = Number(boxId);
  await openWhenClosed(id);
  const quoteMint = await testUsdc(vault());
  for (let i = 0; i < 4; i++) {
    const sol = await view<SolBox>('get_sol_box', { box_id: id });
    const rows = await view<SolBidView[]>('get_sol_bids', { box_id: id, from: 0, limit: 50 });
    if (sol.status === 'Live' && rows.every((r) => r.bid.coins_paid || r.bid.tokens === '0')) return { sol, rows };
    runKeeper(quoteMint);
  }
  throw new Error(`box ${id} not delivered after 4 keeper runs`);
}

async function coins(boxId: string, owner: string): Promise<unknown> {
  const ata = getAssociatedTokenAddressSync(boxMint(vault(), Number(boxId)).publicKey, new PublicKey(owner), true, TOKEN_2022_PROGRAM_ID);
  return { amount: (await getAccount(conn, ata, 'confirmed', TOKEN_2022_PROGRAM_ID)).amount.toString() };
}

async function refundrun(): Promise<unknown> {
  const { boxId: id } = (await create()) as { boxId: number };
  const solTo = Keypair.generate().publicKey.toBase58();
  const msg = JSON.stringify({ box_id: String(id), kind: 'xchain', recipient: Buffer.from(new PublicKey(solTo).toBytes()).toString('hex'), sol_to: solTo });
  await standin(String(id), (NEAR / 2n).toString(), msg);
  await openWhenClosed(id);
  const wnear = async () => BigInt(((await rpc.callFunction({ contractId: WNEAR, method: 'ft_balance_of', args: { account_id: KEEPER } })) as string) ?? '0');
  const before = await wnear();
  runKeeper(await testUsdc(vault()));
  const [row] = await view<SolBidView[]>('get_sol_bids', { box_id: id, from: 0, limit: 1 });
  const gained = (await wnear()) - before;
  const box = await view<{ phase: string }>('get_box', { id });
  if (box.phase !== 'Failed' || !row?.bid.refund_paid || gained !== NEAR / 2n) throw new Error(`refund not claimed: ${JSON.stringify({ phase: box.phase, row, gained: gained.toString() })}`);
  return { boxId: id, refunded: gained.toString(), result: 'REFUND RUN PASSED' };
}

const STEPS: Record<string, (...a: string[]) => Promise<unknown>> = { create, fund, standin, settle, coins, refundrun };
const [step = '', ...rest] = process.argv.slice(2);
const run = STEPS[step];
if (!run) throw new Error(`step must be one of ${Object.keys(STEPS).join(', ')}`);
run(...rest).then(
  (out) => console.log(JSON.stringify(out)),
  (e: unknown) => {
    console.error(e);
    process.exit(1);
  },
);
