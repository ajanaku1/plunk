import { NextResponse } from 'next/server';
import type { OpenBox } from '@/lib/openboxes';

export const dynamic = 'force-dynamic';

/**
 * Open and announced boxes for the site strip, push messages and the X and Telegram bot.
 * Empty until the Solana auction program exists; engineering fills it from the program (PR #9, E4).
 */
export function GET() {
  const boxes: OpenBox[] = [];
  return NextResponse.json({ boxes }, { headers: { 'cache-control': 'no-store' } });
}
