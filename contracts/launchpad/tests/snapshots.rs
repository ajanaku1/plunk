//! $PLUNK snapshots on chain (owner, 2026-12-03): lowest balance per epoch, late buyers wait an epoch.
mod common;
use common::*;
use near_sdk::json_types::U128;
use plunk_launchpad::solana::SolConfig;
use plunk_launchpad::Launchpad;

const A: &str = "AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9";
const B: &str = "9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu";
const C: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

fn keeper_lp() -> Launchpad {
    let mut l = lp();
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(NEAR) });
    ctx_at("keeper.testnet", 0, T0);
    l
}

fn snap(l: &mut Launchpad, epoch: u64, rows: &[(&str, u128)]) {
    l.begin_snapshot(epoch);
    l.record_balances(epoch, rows.iter().map(|(a, b)| (a.to_string(), U128(*b))).collect());
}

fn holders(l: &Launchpad, epoch: u64) -> Vec<(String, u128)> {
    l.get_reward_holders(epoch, 0, 50).into_iter().map(|(a, b)| (a, b.0)).collect()
}

#[test]
fn lowest_balance_counts_and_late_buyers_wait_for_the_next_epoch() {
    let mut l = keeper_lp();
    snap(&mut l, 0, &[(A, 10), (C, 5)]);
    snap(&mut l, 0, &[(A, 4), (B, 50), (C, 5)]); // B bought after the first snapshot
    snap(&mut l, 0, &[(A, 9), (B, 50)]); // C sold out
    assert_eq!(holders(&l, 0), vec![(A.to_string(), 4), (C.to_string(), 0)]);
    assert_eq!(l.get_snapshots(0).count, 3);

    l.post_reward_epoch(0, "00".repeat(32), U128(0));
    snap(&mut l, 1, &[(A, 9), (B, 50)]);
    snap(&mut l, 1, &[(B, 40), (A, 9)]);
    assert_eq!(holders(&l, 1), vec![(A.to_string(), 9), (B.to_string(), 40)]);
}

#[test]
fn a_holder_who_skips_a_snapshot_stays_at_zero() {
    let mut l = keeper_lp();
    snap(&mut l, 0, &[(A, 10)]);
    snap(&mut l, 0, &[]);
    snap(&mut l, 0, &[(A, 10)]);
    assert_eq!(holders(&l, 0), vec![(A.to_string(), 0)]);
}

#[test]
#[should_panic(expected = "snapshots are for the next epoch to post")]
fn only_the_open_epoch_takes_snapshots() {
    keeper_lp().begin_snapshot(1);
}

#[test]
#[should_panic(expected = "keeper only")]
fn only_the_keeper_snapshots() {
    let mut l = keeper_lp();
    ctx_at("dev.testnet", 0, T0);
    l.begin_snapshot(0);
}

#[test]
#[should_panic(expected = "begin a snapshot first")]
fn balances_need_a_snapshot() {
    keeper_lp().record_balances(0, vec![(A.into(), U128(1))]);
}
