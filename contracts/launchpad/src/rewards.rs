//! $PLUNK rewards ledger (specs/002-solana-launch/spec.md, "$PLUNK rewards"). The keeper turns
//! $PLUNK's Meteora fees into wNEAR and sends them here (`{"kind":"rewards"}`), then posts each
//! 12-hour epoch's allocation as a Merkle root over (epoch, Solana address, amount). A holder claims
//! with a signature from their Solana wallet naming where the NEAR goes: a NEAR account, or back to
//! Solana through the keeper. The signature binds the destination, so a relayer can't redirect it.
//! Stored under its own keys, like solana.rs, so adding it needed no state migration.
use crate::claims::Undo;
use crate::solana::{implicit_of, read, write};
use crate::{events, Launchpad, LaunchpadExt};
use near_sdk::json_types::U128;
use near_sdk::serde_json::{self, json};
use near_sdk::{bs58, env, near, require, AccountId, Promise};

const FUND_KEY: &[u8] = b"rw:fund";
const NEXT_KEY: &[u8] = b"rw:next";
const EPOCH_PREFIX: &[u8] = b"rw:ep:";
const CLAIMED_PREFIX: &[u8] = b"rw:cl:";

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Epoch {
    /// Hex of the Merkle root over this epoch's (address, amount) leaves.
    pub root: String,
    pub total: U128,
    pub claimed: U128,
}

fn epoch_key(epoch: u64) -> Vec<u8> {
    [EPOCH_PREFIX, &epoch.to_le_bytes()].concat()
}

fn claimed_key(epoch: u64, pk: &[u8; 32]) -> Vec<u8> {
    [CLAIMED_PREFIX, &epoch.to_le_bytes()[..], pk].concat()
}

fn fund() -> u128 {
    read(FUND_KEY).unwrap_or(0)
}

/// The next epoch the keeper posts, and the one snapshots are being taken for.
pub fn next_epoch() -> u64 {
    read(NEXT_KEY).unwrap_or(0)
}

pub fn epoch(n: u64) -> Option<Epoch> {
    read(&epoch_key(n))
}

fn hex32(s: &str) -> [u8; 32] {
    require!(s.len() == 64, "expected 32 bytes of hex");
    let mut out = [0u8; 32];
    for (i, b) in out.iter_mut().enumerate() {
        *b = u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap_or_else(|_| env::panic_str("bad hex"));
    }
    out
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn pubkey(addr: &str) -> [u8; 32] {
    let v = bs58::decode(addr).into_vec().unwrap_or_default();
    v.try_into().unwrap_or_else(|_| env::panic_str("not a Solana address"))
}

/// Leaf: sha256(0x00 ‖ epoch u64 LE ‖ ed25519 key ‖ amount u128 LE). Same as keeper/rewards.ts.
pub fn leaf(epoch: u64, pk: &[u8; 32], amount: u128) -> [u8; 32] {
    let bytes = [&[0u8][..], &epoch.to_le_bytes(), pk, &amount.to_le_bytes()].concat();
    env::sha256_array(&bytes)
}

/// Inner node: sha256(0x01 ‖ smaller ‖ larger), so a proof needs no left/right flags.
pub fn node(a: &[u8; 32], b: &[u8; 32]) -> [u8; 32] {
    let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
    env::sha256_array(&[&[1u8][..], lo, hi].concat())
}

/// What the holder's Solana wallet signs (signMessage, UTF-8). `to` is a NEAR account or "solana".
pub fn claim_message(contract: &AccountId, epoch: u64, amount: u128, to: &str) -> String {
    format!("plunk rewards on {contract}: epoch {epoch}, {amount} yoctoNEAR to {to}")
}

#[near]
impl Launchpad {
    /// wNEAR waiting to be allocated to an epoch.
    pub fn get_rewards_fund(&self) -> U128 {
        U128(fund())
    }

    pub fn get_reward_epoch(&self, epoch: u64) -> Option<Epoch> {
        self::epoch(epoch)
    }

    /// The next epoch number the keeper posts.
    pub fn get_next_reward_epoch(&self) -> u64 {
        next_epoch()
    }

    pub fn reward_claimed(&self, epoch: u64, sol_addr: String) -> bool {
        env::storage_has_key(&claimed_key(epoch, &pubkey(&sol_addr)))
    }

    /// Keeper only: posts the next epoch's Merkle root, taking `total` from the fund.
    pub fn post_reward_epoch(&mut self, epoch: u64, root: String, total: U128) {
        self.assert_keeper();
        let next = next_epoch();
        require!(epoch == next, "epochs are posted in order");
        hex32(&root);
        require!(total.0 <= fund(), "total is more than the fund");
        write(FUND_KEY, &(fund() - total.0));
        write(&epoch_key(epoch), &Epoch { root: root.clone(), total, claimed: U128(0) });
        write(NEXT_KEY, &(next + 1));
        events::emit("reward_epoch_posted", &json!({ "epoch": epoch, "root": root, "total": total }));
    }

    /// Anyone may submit; the holder's signature says where it goes. `to: None` sends it to Solana.
    pub fn claim_reward(&mut self, epoch: u64, sol_addr: String, amount: U128, proof: Vec<String>, to: Option<AccountId>, signature: String) -> Promise {
        let pk = pubkey(&sol_addr);
        let mut ep = self::epoch(epoch).expect("no such epoch");
        let root = proof.iter().fold(leaf(epoch, &pk, amount.0), |h, p| node(&h, &hex32(p)));
        require!(hex(&root) == ep.root, "not in this epoch's allocation");
        let dest = to.as_ref().map_or("solana".to_owned(), |a| a.to_string());
        let sig: [u8; 64] = bs58::decode(&signature).into_vec().ok().and_then(|v| v.try_into().ok()).expect("bad signature encoding");
        let msg = claim_message(&env::current_account_id(), epoch, amount.0, &dest);
        require!(env::ed25519_verify(&sig, msg.as_bytes(), &pk), "bad signature");
        let ck = claimed_key(epoch, &pk);
        require!(!env::storage_has_key(&ck), "already claimed");
        require!(ep.claimed.0 + amount.0 <= ep.total.0, "epoch overdrawn");
        env::storage_write(&ck, &[1]);
        ep.claimed = U128(ep.claimed.0 + amount.0);
        write(&epoch_key(epoch), &ep);
        events::emit("reward_claimed", &json!({ "epoch": epoch, "sol_addr": sol_addr, "amount": amount, "to": dest }));
        let undo = Undo::Reward { epoch, sol_addr: sol_addr.clone(), amount };
        match to {
            Some(account) => self.pay_near(account, amount.0, undo),
            None => self.pay_out(implicit_of(&sol_addr).expect("valid address"), Some(sol_addr), amount.0, undo),
        }
    }
}

impl Launchpad {
    /// `{"kind":"rewards"}`: wNEAR for $PLUNK holders. Returns false if `msg` isn't one.
    pub(crate) fn take_rewards(&mut self, amount: u128, msg: &str) -> bool {
        let v: serde_json::Value = serde_json::from_str(msg).unwrap_or_default();
        if v["kind"] != "rewards" {
            return false;
        }
        write(FUND_KEY, &(fund() + amount));
        events::emit("rewards_funded", &json!({ "amount": U128(amount) }));
        true
    }
}

/// A failed payout: the holder can claim again.
pub(crate) fn unclaim(epoch: u64, sol_addr: &str, amount: u128) {
    env::storage_remove(&claimed_key(epoch, &pubkey(sol_addr)));
    if let Some(mut ep) = self::epoch(epoch) {
        ep.claimed = U128(ep.claimed.0 - amount);
        write(&epoch_key(epoch), &ep);
    }
}
