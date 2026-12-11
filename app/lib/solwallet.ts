/**
 * Solana wallets through the Wallet Standard (Phantom, Solflare, Backpack all register there), with
 * no wallet UI kit: the app draws its own button, as it does for NEAR. Solana bidders pay in SOL,
 * which 1Click takes directly, so a bid is one plain transfer to the deposit address.
 */
import { SolanaSignAndSendTransaction, type SolanaSignAndSendTransactionFeature, SolanaSignMessage, type SolanaSignMessageFeature } from '@solana/wallet-standard-features';
import { Connection, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { getWallets } from '@wallet-standard/app';
import { networkId } from '@/config';

export type Wallet = ReturnType<ReturnType<typeof getWallets>['get']>[number];
export type SolAccount = Wallet['accounts'][number];
type ConnectFeature = { 'standard:connect': { connect: () => Promise<{ accounts: readonly SolAccount[] }> } };

/** NEAR testnet pairs with Solana devnet. */
export const SOL_CHAIN = networkId === 'mainnet' ? 'solana:mainnet' : 'solana:devnet';
export const SOL_RPC = networkId === 'mainnet' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com';
/** 1Click's asset id for native SOL. */
export const SOL_ASSET = 'nep141:sol.omft.near';
export const LAMPORTS = 1_000_000_000;

/** Installed wallets that can connect and send a Solana transaction on our chain. */
export function solanaWallets(all: readonly Wallet[] = getWallets().get()): Wallet[] {
  return all.filter((w) => 'standard:connect' in w.features && SolanaSignAndSendTransaction in w.features && w.chains.includes(SOL_CHAIN));
}

/** Calls `cb` whenever a wallet registers or leaves; returns the unsubscribe. */
export function onWalletsChange(cb: () => void): () => void {
  const w = getWallets();
  const offs = [w.on('register', cb), w.on('unregister', cb)];
  return () => offs.forEach((off) => off());
}

export async function connectWallet(w: Wallet): Promise<SolAccount> {
  const { accounts } = await (w.features as unknown as ConnectFeature)['standard:connect'].connect();
  const account = accounts.find((a) => a.chains.includes(SOL_CHAIN)) ?? accounts[0];
  if (!account) throw new Error(`${w.name} returned no account`);
  return account;
}

/** Sends `lamports` of SOL from the connected account to `to`; returns the transaction signature (base58). */
export async function sendSol(w: Wallet, account: SolAccount, to: string, lamports: bigint, conn = new Connection(SOL_RPC, 'confirmed')): Promise<string> {
  const from = new PublicKey(account.address);
  const tx = new Transaction({ feePayer: from, recentBlockhash: (await conn.getLatestBlockhash()).blockhash });
  tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: new PublicKey(to), lamports }));
  const feature = (w.features as SolanaSignAndSendTransactionFeature)[SolanaSignAndSendTransaction];
  const [out] = await feature.signAndSendTransaction({ account, chain: SOL_CHAIN, transaction: tx.serialize({ requireAllSignatures: false }) });
  if (!out) throw new Error('the wallet sent nothing back');
  return base58(out.signature);
}

/** Signs `text` (UTF-8) with the connected account; returns the 64-byte signature as base58. */
export async function signText(w: Wallet, account: SolAccount, text: string): Promise<string> {
  const feature = (w.features as Partial<SolanaSignMessageFeature>)[SolanaSignMessage];
  if (!feature) throw new Error(`${w.name} can't sign messages`);
  const [out] = await feature.signMessage({ account, message: new TextEncoder().encode(text) });
  if (!out) throw new Error('the wallet signed nothing');
  return base58(out.signature);
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58(bytes: Uint8Array): string {
  let n = bytes.reduce((acc, b) => acc * 256n + BigInt(b), 0n);
  let s = '';
  while (n > 0n) {
    s = ALPHABET[Number(n % 58n)] + s;
    n /= 58n;
  }
  const zeros = bytes.findIndex((b) => b !== 0);
  return '1'.repeat(zeros === -1 ? bytes.length : zeros) + s;
}

/** The reverse of `base58`; throws on a character outside the alphabet. */
export function unbase58(s: string): Uint8Array {
  let n = 0n;
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('not base58');
    n = n * 58n + BigInt(v);
  }
  const body: number[] = [];
  for (; n > 0n; n /= 256n) body.unshift(Number(n % 256n));
  const zeros = s.length - s.replace(/^1+/, '').length;
  return Uint8Array.from([...new Array<number>(zeros).fill(0), ...body]);
}
