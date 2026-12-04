import type { Metadata } from 'next';
import { RewardsPanel } from '@/components/rewards/RewardsPanel';

export const metadata: Metadata = { title: '$PLUNK rewards', description: '$PLUNK holders earn NEAR from $PLUNK trading fees every 12 hours.' };

export default function RewardsPage() {
  return (
    <article className="docs gutter in">
      <header>
        <h1>$PLUNK rewards</h1>
        <p className="lead">$PLUNK&apos;s trading fees pay its holders in NEAR every 12 hours, from each holder&apos;s lowest balance in that window. Claim to your Solana wallet, or to any NEAR account you name.</p>
      </header>
      <RewardsPanel />
    </article>
  );
}
