/**
 * Runs one 1Click forward to Solana, one step per keeper run, recorded on the launchpad so a re-run
 * never sends twice (contracts/launchpad/src/solana_fwd.rs). The send registers the deposit address
 * on wNEAR and transfers in one transaction, so "registered" is proof the wNEAR went.
 */
import { type Account, actions, type JsonRpcProvider } from 'near-api-js';
import { depositStatus, type Forward, nextForward, requestDeposit } from './oneclick.ts';

export type FwdCtx = { rpc: JsonRpcProvider; near: Account; launchpad: string; wnear: string };
export type FwdJob = { id: string; amount: bigint; asset: string; recipient: string };

const GAS = 100_000_000_000_000n;
const STORAGE = 1_250_000_000_000_000_000_000n; // wNEAR storage_deposit for one account
const ONE_YOCTO = 1n;

async function call<T>(c: FwdCtx, contractId: string, method: string, args: Record<string, unknown>): Promise<T> {
  return (await c.rpc.callFunction({ contractId, method, args })) as T;
}

async function note(c: FwdCtx, methodName: string, args: Record<string, unknown>): Promise<void> {
  await c.near.callFunction({ contractId: c.launchpad, methodName, args, gas: GAS });
}

async function send(c: FwdCtx, job: FwdJob, deposit: string): Promise<void> {
  await c.near.signAndSendTransaction({
    receiverId: c.wnear,
    actions: [
      actions.functionCall('storage_deposit', { account_id: deposit, registration_only: true }, GAS / 2n, STORAGE),
      actions.functionCall('ft_transfer', { receiver_id: deposit, amount: job.amount.toString(), memo: `plunk ${job.id} to solana` }, GAS / 2n, ONE_YOCTO),
    ],
  });
}

/** Moves the forward one step. Returns what arrived on Solana once 1Click has finished, else null. */
export async function runForward(c: FwdCtx, job: FwdJob, nowMs: number): Promise<string | null> {
  const f = await call<Forward | null>(c, c.launchpad, 'get_forward', { id: job.id });
  const sent = f ? (await call<unknown>(c, c.wnear, 'storage_balance_of', { account_id: f.deposit })) !== null : false;
  const step = nextForward(f, sent, f ? await depositStatus(f.deposit) : null, nowMs);
  switch (step.kind) {
    case 'quote': {
      const deposit = await requestDeposit({ amount: job.amount, asset: job.asset, recipient: job.recipient, refundTo: c.near.accountId, nowMs });
      await note(c, 'note_forward', { id: job.id, deposit });
      await send(c, job, deposit);
      console.log(`${job.id}: sent ${job.amount} yocto wNEAR to 1Click (${deposit})`);
      return null;
    }
    case 'send':
      await send(c, job, (f as Forward).deposit);
      return null;
    case 'finish':
      await note(c, 'finish_forward', { id: job.id, amount_out: step.amountOut });
      return step.amountOut;
    case 'done':
      return step.amountOut;
    case 'wait':
      console.log(`${job.id}: 1Click ${step.why}`);
      return null;
    case 'stuck':
      throw new Error(`${job.id}: ${step.why}`);
  }
}
