//! What the keeper sends on to Solana through 1Click (specs/002-solana-launch/spec.md, steps 4 and 8).
//! The keeper keeps no state between runs, so each forward is written down here: a released raise
//! (`box:<id>`) or a payout to a Solana bidder (`out:<n>`), with the 1Click deposit address it was sent
//! to and, once 1Click finishes, how much arrived. Re-runs read this and never send twice.
use crate::solana::{read, write};
use crate::{events, Launchpad, LaunchpadExt};
use near_sdk::json_types::U128;
use near_sdk::serde_json::json;
use near_sdk::{near, require};

const OUT_COUNT: &[u8] = b"sol:outn";
const OUT_PREFIX: &[u8] = b"sol:out:";
const FWD_PREFIX: &[u8] = b"sol:fwd:";

/// wNEAR the keeper received for a Solana bidder and must send on to `sol_to`.
#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Payout {
    pub id: u64,
    pub sol_to: String,
    pub amount: U128,
}

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Forward {
    /// The 1Click deposit address (a NEAR implicit account) the wNEAR goes to.
    pub deposit: String,
    /// Set when 1Click reports success: USDC units for a raise, wNEAR-on-Solana units for a payout.
    pub amount_out: Option<U128>,
}

fn out_key(n: u64) -> Vec<u8> {
    [OUT_PREFIX, &n.to_le_bytes()].concat()
}

fn fwd_key(id: &str) -> Vec<u8> {
    [FWD_PREFIX, id.as_bytes()].concat()
}

/// Called once the keeper has the wNEAR for a Solana bidder (`on_keeper_paid`).
pub(crate) fn queue_payout(sol_to: &str, amount: u128) {
    let id: u64 = read(OUT_COUNT).unwrap_or(0);
    write(&out_key(id), &Payout { id, sol_to: sol_to.to_owned(), amount: U128(amount) });
    write(OUT_COUNT, &(id + 1));
}

pub fn forward(id: &str) -> Option<Forward> {
    read(&fwd_key(id))
}

#[near]
impl Launchpad {
    pub fn get_sol_payouts(&self, from: u64, limit: u64) -> Vec<Payout> {
        let n: u64 = read(OUT_COUNT).unwrap_or(0);
        (from..n.min(from.saturating_add(limit))).filter_map(|i| read(&out_key(i))).collect()
    }

    pub fn get_forward(&self, id: String) -> Option<Forward> {
        forward(&id)
    }

    /// Keeper only, before sending: the deposit address this forward goes to. Can be replaced
    /// (an expired quote) until the forward is finished.
    pub fn note_forward(&mut self, id: String, deposit: String) {
        self.assert_keeper();
        require!(id.starts_with("box:") || id.starts_with("out:"), "id must be box:<n> or out:<n>");
        require!(deposit.len() == 64 && deposit.bytes().all(|b| b.is_ascii_hexdigit()), "deposit must be a 1Click implicit account");
        require!(forward(&id).is_none_or(|f| f.amount_out.is_none()), "forward already finished");
        write(&fwd_key(&id), &Forward { deposit: deposit.clone(), amount_out: None });
        events::emit("solana_forward_noted", &json!({ "id": id, "deposit": deposit }));
    }

    /// Keeper only: 1Click delivered `amount_out` on Solana.
    pub fn finish_forward(&mut self, id: String, amount_out: U128) {
        self.assert_keeper();
        let mut f = forward(&id).expect("no such forward");
        require!(f.amount_out.is_none(), "forward already finished");
        f.amount_out = Some(amount_out);
        write(&fwd_key(&id), &f);
        events::emit("solana_forward_finished", &json!({ "id": id, "amount_out": amount_out }));
    }
}

