//! $PLUNK balance snapshots, kept on chain (owner, 2026-12-03) so the keeper needs no state of its
//! own and anyone can check an epoch's allocation. The keeper takes several snapshots per 12-hour
//! epoch at unannounced hours; each holder earns from their LOWEST balance across them. Only holders
//! in the epoch's first snapshot count, and a holder missing from a later one counts as 0, so buying
//! just before a snapshot never pays (spec, "Who earns").
use crate::rewards::next_epoch;
use crate::solana::{read, write};
use crate::{events, Launchpad, LaunchpadExt};
use near_sdk::json_types::U128;
use near_sdk::serde_json::json;
use near_sdk::{env, near, require};

const STATE_PREFIX: &[u8] = b"rw:sn:";
const HOLDER_PREFIX: &[u8] = b"rw:h:";
const INDEX_PREFIX: &[u8] = b"rw:hi:";

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Snapshots {
    /// Snapshots begun this epoch.
    pub count: u32,
    pub holders: u32,
    /// When the first one began (ns), so the keeper knows when 12 hours are up.
    pub started_at: u64,
}

#[near(serializers = [borsh, json])]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Holder {
    pub addr: String,
    /// Lowest balance so far; what the holder earns from, unless they missed a snapshot.
    pub low: U128,
    /// The last snapshot (1-based) they appeared in.
    pub seen: u32,
}

fn state_key(epoch: u64) -> Vec<u8> {
    [STATE_PREFIX, &epoch.to_le_bytes()].concat()
}

fn holder_key(epoch: u64, i: u32) -> Vec<u8> {
    [HOLDER_PREFIX, &epoch.to_le_bytes()[..], &i.to_le_bytes()].concat()
}

fn index_key(epoch: u64, addr: &str) -> Vec<u8> {
    [INDEX_PREFIX, &epoch.to_le_bytes()[..], addr.as_bytes()].concat()
}

pub fn snapshots(epoch: u64) -> Snapshots {
    read(&state_key(epoch)).unwrap_or_default()
}

/// One holder's balance in the current snapshot `n`, applying the rules above.
fn note(epoch: u64, s: &mut Snapshots, addr: String, balance: u128) {
    let n = s.count;
    let Some(i) = read::<u32>(&index_key(epoch, &addr)) else {
        if n == 1 {
            write(&index_key(epoch, &addr), &s.holders);
            write(&holder_key(epoch, s.holders), &Holder { addr, low: U128(balance), seen: 1 });
            s.holders += 1;
        }
        return;
    };
    let mut h: Holder = read(&holder_key(epoch, i)).expect("holder");
    if h.seen + 1 == n {
        h.low = U128(h.low.0.min(balance));
        h.seen = n;
        write(&holder_key(epoch, i), &h);
    }
}

#[near]
impl Launchpad {
    /// Keeper only: starts a snapshot of the epoch being collected (the next one to post).
    pub fn begin_snapshot(&mut self, epoch: u64) {
        self.assert_keeper();
        require!(epoch == next_epoch(), "snapshots are for the next epoch to post");
        let mut s = snapshots(epoch);
        s.count += 1;
        if s.count == 1 {
            s.started_at = env::block_timestamp();
        }
        write(&state_key(epoch), &s);
        events::emit("snapshot_begun", &json!({ "epoch": epoch, "n": s.count }));
    }

    /// Keeper only: one page of the current snapshot's balances (Solana address, $PLUNK units).
    pub fn record_balances(&mut self, epoch: u64, balances: Vec<(String, U128)>) {
        self.assert_keeper();
        require!(epoch == next_epoch(), "snapshots are for the next epoch to post");
        let mut s = snapshots(epoch);
        require!(s.count > 0, "begin a snapshot first");
        for (addr, bal) in balances {
            require!(crate::solana::valid_address(&addr), "not a Solana address");
            note(epoch, &mut s, addr, bal.0);
        }
        write(&state_key(epoch), &s);
    }

    pub fn get_snapshots(&self, epoch: u64) -> Snapshots {
        snapshots(epoch)
    }

    /// What each holder earns from this epoch: their lowest balance, or 0 if they missed a snapshot.
    pub fn get_reward_holders(&self, epoch: u64, from: u32, limit: u32) -> Vec<(String, U128)> {
        let s = snapshots(epoch);
        (from..s.holders.min(from.saturating_add(limit)))
            .filter_map(|i| read::<Holder>(&holder_key(epoch, i)))
            .map(|h| (h.addr, if h.seen == s.count { h.low } else { U128(0) }))
            .collect()
    }
}
