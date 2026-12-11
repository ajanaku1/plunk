/**
 * The one list of open boxes that the site strip, push messages and the X and Telegram bot all read
 * (founder, PR #9, E4). Served by GET /api/boxes/open. Times are unix milliseconds.
 * `opensAt` is optional: boxes open the moment they are created until the Solana program adds it.
 */
export type OpenBox = {
  id: string;
  name: string;
  ticker: string;
  image?: string;
  chain: 'solana' | 'robinhood';
  opensAt?: number;
  closesAt: number;
  /** Set on devnet and testnet: every post and row says it is a test box. */
  test: boolean;
};

export type OpenPhase = 'soon' | 'open' | 'closed';

export function phaseOf(b: OpenBox, now: number): OpenPhase {
  if (b.opensAt !== undefined && now < b.opensAt) return 'soon';
  return now < b.closesAt ? 'open' : 'closed';
}

/** Boxes worth showing now: open first (closing soonest first), then the ones announced ahead. */
export function liveList(boxes: OpenBox[], now: number): OpenBox[] {
  const open = boxes.filter((b) => phaseOf(b, now) === 'open').sort((a, b) => a.closesAt - b.closesAt);
  const soon = boxes.filter((b) => phaseOf(b, now) === 'soon').sort((a, b) => (a.opensAt ?? 0) - (b.opensAt ?? 0));
  return [...open, ...soon];
}

/** mm:ss for under an hour, otherwise h:mm:ss; never negative. */
export function countdown(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${String(m).padStart(2, '0')}:${s}`;
}
