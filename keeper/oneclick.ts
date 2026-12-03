/**
 * The keeper's 1Click legs (specs/002-solana-launch/spec.md, steps 4 and 8): wNEAR on NEAR to USDC
 * on Solana for a box's raise, and to NEAR on Solana for a Solana bidder's refund. Rules here are pure
 * and unit-tested; `soljob.ts` does the calls.
 */
export const ONE_CLICK = 'https://1click.chaindefuser.com';
/** Solana USDC and wNEAR-on-Solana as 1Click names them (checked 2026-12-01 against /v0/tokens). */
export const SOL_USDC = 'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near';
export const SOL_WNEAR = '1cs_v1:sol:spl:3ZLekZYq2qkZiSpnSvabjit34tUkjSwD1JFuW9as9wBG';
/** 1Click charges about 0.059 NEAR per transfer to Solana; smaller payouts wait (they would arrive as nothing). */
export const MIN_PAYOUT = 100_000_000_000_000_000_000_000n; // 0.1 NEAR
/** Don't send on a quote that expires sooner than this: the deposit might land after it. */
const SEND_MARGIN_MS = 10 * 60 * 1000;
const QUOTE_LIFE_MS = 24 * 60 * 60 * 1000;

export type Forward = { deposit: string; amount_out: string | null };
export type Status = { status: string; quoteResponse?: { quote?: { deadline?: string } }; swapDetails?: { amountOut?: string | null } };
export type Step = { kind: 'quote' } | { kind: 'send' } | { kind: 'wait'; why: string } | { kind: 'finish'; amountOut: string } | { kind: 'done'; amountOut: string } | { kind: 'stuck'; why: string };

/**
 * What to do next with one forward. `sent` is whether the deposit address is registered on wNEAR:
 * the keeper registers it in the same transaction as the transfer, so registered means sent.
 */
export function nextForward(f: Forward | null, sent: boolean, s: Status | null, nowMs: number): Step {
  if (!f) return { kind: 'quote' };
  if (f.amount_out !== null) return { kind: 'done', amountOut: f.amount_out };
  if (!sent) {
    const deadline = Date.parse(s?.quoteResponse?.quote?.deadline ?? '');
    const fresh = s?.status === 'PENDING_DEPOSIT' && deadline - nowMs > SEND_MARGIN_MS;
    return fresh ? { kind: 'send' } : { kind: 'quote' };
  }
  const st = s?.status ?? 'UNKNOWN';
  if (st === 'SUCCESS' && s?.swapDetails?.amountOut) return { kind: 'finish', amountOut: s.swapDetails.amountOut };
  if (st === 'REFUNDED' || st === 'FAILED' || st === 'INCOMPLETE_DEPOSIT') return { kind: 'stuck', why: `1Click ${st}; the wNEAR goes back to the keeper account` };
  return { kind: 'wait', why: st };
}

export type QuoteArgs = { amount: bigint; asset: string; recipient: string; refundTo: string; nowMs: number };

export function quoteBody(a: QuoteArgs): Record<string, unknown> {
  return {
    dry: false, swapType: 'EXACT_INPUT', slippageTolerance: 100,
    originAsset: 'nep141:wrap.near', depositType: 'ORIGIN_CHAIN', amount: a.amount.toString(),
    destinationAsset: a.asset, recipient: a.recipient, recipientType: 'DESTINATION_CHAIN',
    refundTo: a.refundTo, refundType: 'ORIGIN_CHAIN', deadline: new Date(a.nowMs + QUOTE_LIFE_MS).toISOString(),
  };
}

export async function requestDeposit(a: QuoteArgs): Promise<string> {
  const r = await fetch(`${ONE_CLICK}/v0/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(quoteBody(a)) });
  const j = (await r.json().catch(() => null)) as { quote?: { depositAddress?: string }; message?: string } | null;
  const deposit = j?.quote?.depositAddress;
  if (!r.ok || !deposit) throw new Error(`1Click quote refused (${r.status}): ${j?.message ?? 'no deposit address'}`);
  return deposit;
}

export async function depositStatus(deposit: string): Promise<Status | null> {
  const r = await fetch(`${ONE_CLICK}/v0/status?depositAddress=${encodeURIComponent(deposit)}`);
  return r.ok ? ((await r.json()) as Status) : null;
}
