/**
 * Phase 3 done_when (specs/002-solana-launch): a Solana-wallet-only user bids and receives coins on
 * devnet through the app. 1Click is stood in (owner, 2026-12-02): a local server answers the app's
 * quote, and once the wallet's SOL reaches the deposit address the stand-in puts wNEAR into the box
 * with exactly the bid msg the app asked for. Chain steps run in keeper/e2e-sol.ts.
 */
import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { expect, type Page, test } from '@playwright/test';
import { implicitOf } from '../lib/solana';

const KEEPER_DIR = path.resolve(__dirname, '../../keeper');
const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
const BID_NEAR = '1000000000000000000000000';
const bidder = Keypair.generate();
const deposit = Keypair.generate().publicKey.toBase58();
const stub = { status: 'PENDING_DEPOSIT', msg: '' };

/** One chain step; its last stdout line is JSON. */
function chain<T>(...args: string[]): T {
  const out = execFileSync('node', ['e2e-sol.ts', ...args], { cwd: KEEPER_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  return JSON.parse(out.trim().split('\n').at(-1) ?? 'null') as T;
}

/** 1Click stand-in: quote, status, empty token list. */
function oneClickStub(): Server {
  return createServer((req, res) => {
    const reply = (body: unknown, code = 200) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.method === 'POST' && req.url === '/v0/quote') {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        const q = JSON.parse(raw) as { amount: string; deadline: string; customRecipientMsg: string };
        stub.msg = q.customRecipientMsg;
        reply({ quote: { depositAddress: deposit, amountIn: q.amount, amountInFormatted: (Number(q.amount) / 1e9).toString(), amountOut: BID_NEAR, amountOutFormatted: '1', deadline: q.deadline } }, 201);
      });
      return;
    }
    if (req.url?.startsWith('/v0/status')) return reply({ status: stub.status });
    reply([]);
  }).listen(3124);
}

/** A Wallet Standard wallet in the page whose signing happens in Node with the bidder's devnet key. */
async function fakeWallet(page: Page): Promise<void> {
  await page.exposeFunction('__solSend', async (bytes: number[]) => {
    const tx = Transaction.from(Uint8Array.from(bytes));
    tx.sign(bidder);
    const sig = await conn.sendRawTransaction(tx.serialize());
    await conn.confirmTransaction(sig, 'confirmed');
    return Array.from(tx.signature ?? []);
  });
  await page.addInitScript(({ address, publicKey }) => {
    const send = (window as unknown as { __solSend: (b: number[]) => Promise<number[]> }).__solSend;
    const account = { address, publicKey: Uint8Array.from(publicKey), chains: ['solana:devnet'], features: ['solana:signAndSendTransaction'] };
    const wallet = {
      version: '1.0.0', name: 'E2E Wallet', icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains: ['solana:devnet'], accounts: [account],
      features: {
        'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
        'standard:events': { version: '1.0.0', on: () => () => undefined },
        'solana:signAndSendTransaction': {
          version: '1.0.0', supportedTransactionVersions: ['legacy'],
          signAndSendTransaction: async (...inputs: { transaction: Uint8Array }[]) =>
            Promise.all(inputs.map(async (i) => ({ signature: Uint8Array.from(await send(Array.from(i.transaction))) }))),
        },
      },
    };
    const register = ({ register: r }: { register: (w: unknown) => void }) => r(wallet);
    window.addEventListener('wallet-standard:app-ready', (e) => register((e as CustomEvent).detail));
    window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
  }, { address: bidder.publicKey.toBase58(), publicKey: Array.from(bidder.publicKey.toBytes()) });
}

test('a Solana-wallet-only user bids through the app and receives the coins on devnet', async ({ page }) => {
  const server = oneClickStub();
  try {
    const { boxId } = chain<{ boxId: number }>('create');
    chain('fund', bidder.publicKey.toBase58(), '20000000');
    await fakeWallet(page);

    await page.goto(`/box/${boxId}`);
    await page.getByRole('button', { name: 'Connect E2E Wallet' }).click();
    await page.locator('#solamt').fill('0.01');
    await page.getByRole('button', { name: 'Bid 0.01 SOL' }).click();
    // before the deposit lands: shown until the first status poll answers, then the stand-in's status
    await expect(page.getByTestId('sol-bid-status')).toHaveText(/^(waiting for deposit|PENDING_DEPOSIT)$/, { timeout: 60_000 });
    expect(await conn.getBalance(new PublicKey(deposit))).toBe(10_000_000); // the wallet's 0.01 SOL reached the deposit address
    expect(JSON.parse(stub.msg)).toEqual({ box_id: String(boxId), kind: 'xchain', recipient: implicitOf(bidder.publicKey.toBase58()), sol_to: bidder.publicKey.toBase58() });

    chain('standin', String(boxId), BID_NEAR, stub.msg);
    stub.status = 'SUCCESS';
    await expect(page.getByTestId('sol-bid-status')).toHaveText('SUCCESS', { timeout: 30_000 });

    chain('settle', String(boxId));
    const { amount } = chain<{ amount: string }>('coins', String(boxId), bidder.publicKey.toBase58());
    expect(BigInt(amount)).toBeGreaterThan(0n);

    await page.reload();
    await page.getByRole('button', { name: 'Connect E2E Wallet to see your coins' }).click();
    await expect(page.getByTestId('sol-status')).toHaveText(/Live on Solana/, { timeout: 30_000 });
    await expect(page.getByTestId('sol-mine')).toHaveText(/^([\d.,]+)M of \1M sent$/, { timeout: 30_000 });
  } finally {
    server.close();
  }
});
