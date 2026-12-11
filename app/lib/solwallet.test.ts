import { Connection, Keypair, SystemInstruction, SystemProgram, Transaction } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { base58, connectWallet, SOL_CHAIN, sendSol, solanaWallets, type Wallet } from './solwallet';

const me = Keypair.generate();
const deposit = Keypair.generate().publicKey.toBase58();
const account = { address: me.publicKey.toBase58(), publicKey: me.publicKey.toBytes(), chains: [SOL_CHAIN], features: [] } as const;

function fakeWallet(sent: Uint8Array[], chains: string[] = [SOL_CHAIN]): Wallet {
  return {
    version: '1.0.0', name: 'Fake', icon: 'data:image/svg+xml,', chains, accounts: [],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'solana:signAndSendTransaction': {
        version: '1.0.0', supportedTransactionVersions: ['legacy'],
        signAndSendTransaction: async ({ transaction }: { transaction: Uint8Array }) => {
          sent.push(transaction);
          return [{ signature: new Uint8Array(64).fill(7) }];
        },
      },
    },
  } as unknown as Wallet;
}

const conn = { getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1 }) } as unknown as Connection;

describe('Solana wallet', () => {
  it('lists only wallets that connect and send on our chain', () => {
    expect(solanaWallets([fakeWallet([]), fakeWallet([], ['solana:testnet'])])).toHaveLength(1);
  });

  it('pays the deposit address the exact lamports, signed by the connected account', async () => {
    const sent: Uint8Array[] = [];
    const w = fakeWallet(sent);
    const acc = await connectWallet(w);
    const sig = await sendSol(w, acc, deposit, 250_000_000n, conn);
    expect(sig).toBe(base58(new Uint8Array(64).fill(7)));
    const tx = Transaction.from(sent[0]);
    expect(tx.feePayer?.toBase58()).toBe(acc.address);
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.equals(SystemProgram.programId)).toBe(true);
    const t = SystemInstruction.decodeTransfer(tx.instructions[0]);
    expect([t.fromPubkey.toBase58(), t.toPubkey.toBase58(), t.lamports]).toEqual([acc.address, deposit, 250_000_000n]);
  });

  it('base58 matches Solana addresses, leading zeros included', () => {
    expect(base58(me.publicKey.toBytes())).toBe(me.publicKey.toBase58());
    expect(base58(new Uint8Array([0, 0, 1]))).toBe('112');
  });
});
