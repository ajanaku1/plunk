//! Solana boxes (specs/002-solana-launch/design.md): the auction runs here, the coin lives on Solana.
//! Stored under their own keys, outside the root struct, so adding them needed no state migration.
use crate::{events, Launchpad, LaunchpadExt};
use near_sdk::json_types::U128;
use near_sdk::serde_json::json;
use crate::types::Phase;
use near_sdk::{assert_one_yocto, borsh, bs58, env, near, require, AccountId, Gas, NearToken, Promise, PromiseError};

const CONFIG_KEY: &[u8] = b"sol:cfg";
const BOX_PREFIX: &[u8] = b"sol:box:";
const TO_PREFIX: &[u8] = b"sol:to:";
const GAS_FT: Gas = Gas::from_tgas(15);
const GAS_CALLBACK: Gas = Gas::from_tgas(10);

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SolConfig {
    /// Plunk's keeper: takes the raise to Solana, confirms the pool, delivers coins, relays refunds.
    pub keeper: Option<AccountId>,
    /// The most wNEAR one Solana box may take in (about 1 SOL, decision S8). 0 turns Solana boxes off.
    pub max_raise: U128,
}

#[near(serializers = [borsh, json])]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SolStatus {
    /// Taking bids, or cleared and not yet handed to the keeper.
    Bidding,
    /// The pool half of the raise is with the keeper.
    Released,
    /// Coin, pool and lock confirmed on Solana.
    Live,
    /// The keeper sent the raise back; bidders are refunded from what came back.
    Returned,
}

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SolBox {
    pub status: SolStatus,
    /// wNEAR handed to the keeper at release.
    pub released: U128,
    /// wNEAR the keeper sent back, if the Solana side could not be finished.
    pub returned: U128,
    pub mint: Option<String>,
    pub pool: Option<String>,
}

fn key(prefix: &[u8], parts: &[u64]) -> Vec<u8> {
    let mut k = prefix.to_vec();
    parts.iter().for_each(|p| k.extend_from_slice(&p.to_le_bytes()));
    k
}

fn read<T: borsh::BorshDeserialize>(k: &[u8]) -> Option<T> {
    env::storage_read(k).map(|b| borsh::from_slice(&b).expect("solana state"))
}

fn write<T: borsh::BorshSerialize>(k: &[u8], v: &T) {
    env::storage_write(k, &borsh::to_vec(v).expect("solana state"));
}

pub fn config() -> SolConfig {
    read(CONFIG_KEY).unwrap_or_default()
}

pub fn sol_box(box_id: u64) -> Option<SolBox> {
    read(&key(BOX_PREFIX, &[box_id]))
}

pub(crate) fn put_sol_box(box_id: u64, b: &SolBox) {
    write(&key(BOX_PREFIX, &[box_id]), b);
}

pub fn sol_to(box_id: u64, bid_id: u32) -> Option<String> {
    read(&key(TO_PREFIX, &[box_id, bid_id as u64]))
}

pub(crate) fn put_sol_to(box_id: u64, bid_id: u32, addr: &str) {
    write(&key(TO_PREFIX, &[box_id, bid_id as u64]), &addr.to_owned());
}

/// A Solana address is the base58 of a 32-byte ed25519 public key.
pub fn valid_address(s: &str) -> bool {
    (32..=44).contains(&s.len()) && bs58::decode(s).into_vec().is_ok_and(|v| v.len() == 32)
}

/// The NEAR implicit account of the same key. A Solana-only bidder bids with this as recipient, so
/// their bids, late credits and refunds stay their own without them needing a NEAR account.
pub fn implicit_of(addr: &str) -> Option<AccountId> {
    let v = bs58::decode(addr).into_vec().ok().filter(|v| v.len() == 32)?;
    v.iter().map(|b| format!("{b:02x}")).collect::<String>().parse().ok()
}

#[near]
impl Launchpad {
    /// Owner only. Sets the keeper and the raise cap together.
    #[payable]
    pub fn set_sol_config(&mut self, config: SolConfig) {
        assert_one_yocto();
        self.assert_owner();
        write(CONFIG_KEY, &config);
        events::emit("sol_config_set", &config);
    }

    pub fn get_sol_config(&self) -> SolConfig {
        config()
    }

    pub fn get_sol_box(&self, box_id: u64) -> Option<SolBox> {
        sol_box(box_id)
    }

    /// The Solana address a bid's coins go to.
    pub fn get_sol_to(&self, box_id: u64, bid_id: u32) -> Option<String> {
        sol_to(box_id, bid_id)
    }

    /// Same as `create_box`, but the coin will live on Solana. Every bid must name a Solana address.
    #[payable]
    pub fn create_solana_box(&mut self, args: crate::types::BoxArgs) -> u64 {
        let c = config();
        require!(c.keeper.is_some() && c.max_raise.0 > 0, "solana boxes are off");
        require!(args.solana_share_bps.unwrap_or(0) == 0, "a solana box has no solana share");
        let id = self.create_box(args);
        put_sol_box(id, &SolBox { status: SolStatus::Bidding, released: U128(0), returned: U128(0), mint: None, pool: None });
        events::emit("solana_box_created", &json!({ "box_id": id, "max_raise": c.max_raise }));
        id
    }

    #[private]
    pub fn on_sol_released(&mut self, box_id: u64, amount: U128, #[callback_result] r: Result<(), PromiseError>) {
        if r.is_err() {
            return; // still Bidding: `retry_open` sends it again
        }
        let mut sb = sol_box(box_id).expect("solana box");
        sb.status = SolStatus::Released;
        sb.released = amount;
        put_sol_box(box_id, &sb);
        events::emit("solana_released", &json!({ "box_id": box_id, "amount": amount, "keeper": config().keeper }));
    }

    /// Keeper only: the coin is minted, the pool is seeded and its position locked on Solana.
    /// The box opens and the 1% raise fee is booked (held back until now in case of a return).
    pub fn confirm_solana(&mut self, box_id: u64, mint: String, pool: String) {
        self.assert_keeper();
        require!(valid_address(&mint) && valid_address(&pool), "mint and pool must be solana addresses");
        let mut sb = sol_box(box_id).expect("not a solana box");
        require!(sb.status == SolStatus::Released, "raise not released");
        sb.status = SolStatus::Live;
        sb.mint = Some(mint.clone());
        sb.pool = Some(pool.clone());
        put_sol_box(box_id, &sb);
        let b = self.boxes.get_mut(&box_id).unwrap();
        b.phase = Phase::Open;
        b.open_at = env::block_timestamp();
        let o = b.opening.clone().unwrap_or_default();
        self.protocol_fees += crate::open::raise_fee(o.accepted_total.0);
        events::emit("box_opened", &json!({ "box_id": box_id, "price": o.price, "accepted_total": o.accepted_total, "mint": mint, "pool": pool }));
    }
}

impl Launchpad {
    pub(crate) fn assert_keeper(&self) {
        require!(config().keeper.is_some_and(|k| k == env::predecessor_account_id()), "keeper only");
    }

    /// Hands the pool half of the raise (accepted minus the 1% fee) to the keeper, who swaps it to
    /// USDC on Solana. The fee stays here until `confirm_solana`.
    pub(crate) fn release_sol(&mut self, box_id: u64) -> Promise {
        let keeper = config().keeper.expect("solana boxes are off");
        let amount = self.boxes.get(&box_id).and_then(|b| b.opening.as_ref()).map(crate::open::Opening::pool_near).expect("opening state");
        crate::ref_ext::ext_ft::ext(self.config.wnear.clone())
            .with_attached_deposit(NearToken::from_yoctonear(1))
            .with_static_gas(GAS_FT)
            .ft_transfer(keeper, U128(amount), Some(format!("plunk box {box_id} to solana")))
            .then(Self::ext(env::current_account_id()).with_static_gas(GAS_CALLBACK).on_sol_released(box_id, U128(amount)))
    }
}

/// True when a bid can't go into this Solana box: no valid Solana address, or over the cap.
pub fn bid_blocked(box_id: u64, total_in: u128, amount: u128, to: Option<&str>) -> bool {
    sol_box(box_id).is_some() && (!to.is_some_and(valid_address) || total_in + amount > config().max_raise.0)
}
