export type NetworkId = 'mainnet' | 'testnet';

/** The launchpad account per network; each coin lives at `<ticker>.<launchpad>`. */
const launchpadPerNetwork: Record<NetworkId, string> = {
  mainnet: 'plunk.near',
  testnet: 'plunk.testnet',
};

export const networkId: NetworkId = 'testnet';
export const launchpadId: string = launchpadPerNetwork[networkId];
export const rpcUrls: Record<NetworkId, string[]> = {
  mainnet: ['https://free.rpc.fastnear.com', 'https://rpc.mainnet.near.org'],
  testnet: ['https://test.rpc.fastnear.com', 'https://rpc.testnet.near.org'],
};

const explorerPerNetwork: Record<NetworkId, string> = {
  mainnet: 'https://nearblocks.io',
  testnet: 'https://testnet.nearblocks.io',
};

export function explorerAccount(id: string): string {
  return `${explorerPerNetwork[networkId]}/address/${id}`;
}

export function explorerTx(hash: string): string {
  return `${explorerPerNetwork[networkId]}/txns/${hash}`;
}

/**
 * Robinhood Chain screens are built but stay off until its contracts land (phase 3). While off, every
 * launch is on Solana and no Robinhood Chain fee split is shown. Country hiding waits for Robinhood's list.
 */
export const ROBINHOOD_CHAIN_ON = false;

/** Raise caps for the first mainnet launches (founder, 2026-12-09). */
export const RAISE_CAP = { solana: '5 SOL', robinhood: '0.2 ETH' } as const;

/** The founder's X and Telegram alert channels. Empty until he creates them; empty links are not shown. */
export const ALERT_LINKS: { x: string; telegram: string } = { x: '', telegram: '' };
