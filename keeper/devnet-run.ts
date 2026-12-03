/**
 * Phase 2 done_when (specs/002-solana-launch/spec.md): on Solana devnet, a scripted box run ends with
 * a locked pool and every winner paid. The NEAR side and the 1Click legs are stood in (D6): winners
 * come from a made-up bid list and a throwaway "USDC" mint plays the quote.
 * Env: SOL_VAULT_KEY_FILE — a throwaway devnet keypair (JSON byte array), created here if missing.
 * Never point it at a real vault.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { CpAmm } from '@meteora-ag/cp-amm-sdk';
import { createMint, getAccount, getMint, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_2022_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { deliver, ensureCoin, ensurePool } from './solana.ts';
import { boxSeed, pendingDeliveries, POOL_COINS, type SolBidView, TOTAL_SUPPLY } from './solbox.ts';

const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
const NEAR_COIN = 10n ** 24n;
const QUOTE_UNITS = 100_000_000n; // 100 test USDC (6 decimals)

function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) process.exitCode = 1;
}

function loadVault(path: string): Keypair {
  if (!existsSync(path)) writeFileSync(path, JSON.stringify([...Keypair.generate().secretKey]), { mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8')) as number[]));
}

async function fund(vault: Keypair): Promise<void> {
  if ((await conn.getBalance(vault.publicKey)) >= LAMPORTS_PER_SOL) return;
  const sig = await conn.requestAirdrop(vault.publicKey, 2 * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, 'confirmed');
}

async function testUsdc(vault: Keypair): Promise<PublicKey> {
  const kp = Keypair.fromSeed(boxSeed(vault.secretKey, 0, 'mint').map((b) => b ^ 0xff));
  if (!(await conn.getAccountInfo(kp.publicKey))) await createMint(conn, vault, vault.publicKey, null, 6, kp);
  const ata = await getOrCreateAssociatedTokenAccount(conn, vault, kp.publicKey, vault.publicKey);
  if (ata.amount < QUOTE_UNITS) await mintTo(conn, vault, kp.publicKey, ata.address, vault, QUOTE_UNITS);
  return kp.publicKey;
}

function bids(): SolBidView[] {
  const fills = [120_000_000n, 30_000_000n, 7_500_000n];
  return fills.map((coins, id) => ({ bid: { id, budget: '0', tokens: (coins * NEAR_COIN).toString(), refund: '0', coins_paid: false, refund_paid: false }, sol_to: Keypair.generate().publicKey.toBase58() }));
}

async function balance(owner: PublicKey, mint: PublicKey): Promise<bigint> {
  const ata = getAssociatedTokenAddressSync(mint, owner, true, TOKEN_2022_PROGRAM_ID);
  return (await getAccount(conn, ata, 'confirmed', TOKEN_2022_PROGRAM_ID)).amount;
}

async function main(): Promise<void> {
  const vault = loadVault(process.env.SOL_VAULT_KEY_FILE ?? '');
  await fund(vault);
  const boxId = Math.floor(Date.now() / 1000);
  console.log(`vault ${vault.publicKey.toBase58()}, box ${boxId}`);
  const usdc = await testUsdc(vault);
  const mint = await ensureCoin(conn, vault, boxId, { name: 'Devnet Plunk', ticker: 'dplk', image: 'https://plunkfun.vercel.app/icon.png' });
  const setup = await ensurePool(conn, vault, boxId, { mint: usdc, amount: QUOTE_UNITS }, 100);
  const owed = pendingDeliveries(bids());
  const paid = await deliver(conn, vault, boxId, mint, owed);
  const again = await deliver(conn, vault, boxId, mint, owed);

  const m = await getMint(conn, mint, 'confirmed', TOKEN_2022_PROGRAM_ID);
  check(m.mintAuthority === null && m.supply === TOTAL_SUPPLY, 'coin: 1B supply, minting off');
  const pos = await new CpAmm(conn).fetchPositionState(setup.position);
  check(pos.unlockedLiquidity.isZero() && !pos.permanentLockedLiquidity.isZero(), 'pool: position permanently locked');
  for (const d of owed) check((await balance(new PublicKey(d.to), mint)) === d.amount, `winner ${d.bidId} paid ${d.amount}`);
  check(paid.length === owed.length && again.length === owed.length, 'every winner reported paid');
  const spent = owed.reduce((s, d) => s + d.amount, 0n);
  check((await balance(vault.publicKey, mint)) === TOTAL_SUPPLY - POOL_COINS - spent, 'second delivery paid nobody twice');
  console.log(process.exitCode ? 'DEVNET RUN FAILED' : `DEVNET RUN PASSED (pool ${setup.pool.toBase58()})`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
