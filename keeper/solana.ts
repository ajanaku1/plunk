/**
 * Solana side of a Solana box (specs/002-solana-launch/spec.md, steps 5-7). Every step is safe to
 * re-run: the coin and the pool sit at addresses fixed by the box id, and deliveries are found by memo.
 */
import { CollectFeeMode, CpAmm, ActivationType, BaseFeeMode, getBaseFeeParams, MAX_SQRT_PRICE, MIN_SQRT_PRICE } from '@meteora-ag/cp-amm-sdk';
import {
  AuthorityType, createAssociatedTokenAccountIdempotentInstruction, createInitializeInstruction, createInitializeMetadataPointerInstruction,
  createInitializeMint2Instruction, createMintToInstruction, createSetAuthorityInstruction, createTransferCheckedInstruction,
  ExtensionType, getAssociatedTokenAddressSync, getMintLen, LENGTH_SIZE, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, TYPE_SIZE,
} from '@solana/spl-token';
import { type Connection, Keypair, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import BN from 'bn.js';
import { boxSeed, chunks, type Delivery, deliveredIds, deliveryMemo, metadataUri, POOL_COINS, poolFeeBps, SPL_DECIMALS, TOTAL_SUPPLY } from './solbox.ts';

const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const PER_TX = 6;

export type CoinMeta = { name: string; ticker: string; image: string };
export type Setup = { mint: PublicKey; pool: PublicKey; position: PublicKey };

export function boxMint(vault: Keypair, boxId: number): Keypair {
  return Keypair.fromSeed(boxSeed(vault.secretKey, boxId, 'mint'));
}

function vaultAta(vault: PublicKey, mint: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(mint, vault, false, TOKEN_2022_PROGRAM_ID);
}

/** One transaction: Token-2022 mint with name/ticker on the token, full supply to the vault, minting switched off for good. */
export async function ensureCoin(conn: Connection, vault: Keypair, boxId: number, meta: CoinMeta): Promise<PublicKey> {
  const mint = boxMint(vault, boxId);
  if (await conn.getAccountInfo(mint.publicKey)) return mint.publicKey;
  const fields = { name: meta.name, symbol: meta.ticker.toUpperCase(), uri: metadataUri(meta.image) };
  const space = getMintLen([ExtensionType.MetadataPointer]);
  const metaLen = TYPE_SIZE + LENGTH_SIZE + 4 + 32 + 32 + 12 + fields.name.length + fields.symbol.length + fields.uri.length;
  const lamports = await conn.getMinimumBalanceForRentExemption(space + metaLen);
  const m = mint.publicKey, v = vault.publicKey, ata = vaultAta(v, m), P = TOKEN_2022_PROGRAM_ID;
  const tx = new Transaction().add(
    SystemProgram.createAccount({ fromPubkey: v, newAccountPubkey: m, space, lamports, programId: P }),
    createInitializeMetadataPointerInstruction(m, v, m, P),
    createInitializeMint2Instruction(m, SPL_DECIMALS, v, null, P),
    createInitializeInstruction({ programId: P, metadata: m, updateAuthority: v, mint: m, mintAuthority: v, ...fields }),
    createAssociatedTokenAccountIdempotentInstruction(v, ata, v, m, P),
    createMintToInstruction(m, ata, v, TOTAL_SUPPLY, [], P),
    createSetAuthorityInstruction(m, v, AuthorityType.MintTokens, null, [], P),
  );
  await sendAndConfirmTransaction(conn, tx, [vault, mint]);
  return m;
}

/** Meteora DAMM v2, full range, half the supply against the box's quote (SOL, S11), fees in the quote only, position locked forever. */
export async function ensurePool(conn: Connection, vault: Keypair, boxId: number, quote: { mint: PublicKey; amount: bigint }, feeBps: number): Promise<Setup> {
  const amm = new CpAmm(conn);
  const mint = boxMint(vault, boxId).publicKey;
  const positionNft = Keypair.fromSeed(boxSeed(vault.secretKey, boxId, 'position'));
  const tokenAAmount = new BN(POOL_COINS.toString()), tokenBAmount = new BN(quote.amount.toString());
  const range = { minSqrtPrice: MIN_SQRT_PRICE, maxSqrtPrice: MAX_SQRT_PRICE };
  const { initSqrtPrice, liquidityDelta } = amm.preparePoolCreationParams({ tokenAAmount, tokenBAmount, ...range, collectFeeMode: CollectFeeMode.OnlyB });
  const fee = poolFeeBps(feeBps);
  const baseFee = getBaseFeeParams({ baseFeeMode: BaseFeeMode.FeeTimeSchedulerLinear, feeTimeSchedulerParam: { startingFeeBps: fee, endingFeeBps: fee, numberOfPeriod: 0, totalDuration: 0 } });
  const quoteProgram = (await conn.getAccountInfo(quote.mint))?.owner ?? TOKEN_PROGRAM_ID;
  const { tx, pool, position } = await amm.createCustomPool({
    payer: vault.publicKey, creator: vault.publicKey, positionNft: positionNft.publicKey,
    tokenAMint: mint, tokenBMint: quote.mint, tokenAAmount, tokenBAmount,
    sqrtMinPrice: range.minSqrtPrice, sqrtMaxPrice: range.maxSqrtPrice, liquidityDelta, initSqrtPrice,
    poolFees: { baseFee, compoundingFeeBps: 0, padding: 0, dynamicFee: null },
    hasAlphaVault: false, activationType: ActivationType.Timestamp, collectFeeMode: CollectFeeMode.OnlyB, activationPoint: null,
    tokenAProgram: TOKEN_2022_PROGRAM_ID, tokenBProgram: quoteProgram, isLockLiquidity: true,
  });
  if (!(await amm.isPoolExist(pool))) await sendAndConfirmTransaction(conn, tx, [vault, positionNft]);
  return { mint, pool, position };
}

async function memosOn(conn: Connection, account: PublicKey): Promise<(string | null)[]> {
  const memos: (string | null)[] = [];
  for (let before: string | undefined; ;) {
    const page = await conn.getSignaturesForAddress(account, { before, limit: 1000 });
    memos.push(...page.filter((s) => !s.err).map((s) => s.memo));
    if (page.length < 1000) return memos;
    before = page[page.length - 1].signature;
  }
}

/** Pays winners not already paid (by memo), a few per transaction. Returns every bid id paid so far, for `mark_delivered`. */
export async function deliver(conn: Connection, vault: Keypair, boxId: number, mint: PublicKey, owed: Delivery[]): Promise<number[]> {
  const from = vaultAta(vault.publicKey, mint), P = TOKEN_2022_PROGRAM_ID;
  const done = deliveredIds(boxId, await memosOn(conn, from));
  for (const batch of chunks(owed.filter((d) => !done.has(d.bidId)), PER_TX)) {
    const tx = new Transaction();
    for (const d of batch) {
      const to = new PublicKey(d.to), ata = getAssociatedTokenAddressSync(mint, to, true, P);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(vault.publicKey, ata, to, mint, P));
      tx.add(createTransferCheckedInstruction(from, mint, ata, vault.publicKey, d.amount, SPL_DECIMALS, [], P));
    }
    const ids = batch.map((d) => d.bidId);
    tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(deliveryMemo(boxId, ids)) }));
    await sendAndConfirmTransaction(conn, tx, [vault]);
    for (const id of ids) done.add(id);
  }
  return owed.map((d) => d.bidId).filter((id) => done.has(id));
}
