import { defineConfig } from '@playwright/test';

/** Phase 3 check (specs/002-solana-launch): the app on NEAR testnet with a 1Click stand-in on :3124. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: '.next/e2e-results',
  timeout: 20 * 60_000,
  use: { baseURL: 'http://localhost:3123', headless: true, actionTimeout: 60_000, navigationTimeout: 120_000 },
  webServer: {
    command: 'pnpm exec next dev -p 3123',
    url: 'http://localhost:3123',
    timeout: 120_000,
    reuseExistingServer: false,
    env: { ONE_CLICK_URL: 'http://127.0.0.1:3124', NEXT_PUBLIC_XCHAIN_STUB: '1', NEXT_DIST_DIR: '.next/e2e' },
  },
});
