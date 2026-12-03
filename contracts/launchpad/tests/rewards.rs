//! $PLUNK rewards ledger rules (specs/002-solana-launch/spec.md); payouts are in the sandbox test
//! (contracts/integration/tests/rewards.rs).
mod common;
use common::*;
use near_contract_standards::fungible_token::receiver::FungibleTokenReceiver;
use near_sdk::json_types::U128;
use plunk_launchpad::rewards::{leaf, node};
use plunk_launchpad::solana::SolConfig;
use plunk_launchpad::Launchpad;

const ROOT: &str = "4bbb9d4301cf0fbec5599c0fe0a5f61bdda8113588bfada285f999e61b811a8a";

fn funded(amount: u128) -> Launchpad {
    let mut l = lp();
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(NEAR) });
    ctx_at(WNEAR, 0, T0);
    let _ = l.ft_on_transfer(id("keeper.testnet"), U128(amount), r#"{"kind":"rewards"}"#.into());
    ctx_at("keeper.testnet", 0, T0);
    l
}

#[test]
fn funding_then_posting_moves_the_fund_into_the_epoch() {
    let mut l = funded(10 * NEAR);
    assert_eq!(l.get_rewards_fund(), U128(10 * NEAR));
    l.post_reward_epoch(0, ROOT.into(), U128(6 * NEAR));
    assert_eq!(l.get_rewards_fund(), U128(4 * NEAR));
    assert_eq!(l.get_next_reward_epoch(), 1);
    assert_eq!(l.get_reward_epoch(0).unwrap().total, U128(6 * NEAR));
}

#[test]
fn tree_matches_the_keeper() {
    let key = |s: &str| -> [u8; 32] { near_sdk::bs58::decode(s).into_vec().unwrap().try_into().unwrap() };
    let a = leaf(1, &key("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9"), 3 * NEAR);
    let b = leaf(1, &key("9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu"), 3 * NEAR);
    let hex: String = node(&a, &b).iter().map(|x| format!("{x:02x}")).collect();
    assert_eq!(hex, ROOT, "same root as keeper/rewards.test.ts");
    assert_eq!(node(&a, &b), node(&b, &a), "order-free");
}

#[test]
#[should_panic(expected = "total is more than the fund")]
fn cannot_post_more_than_was_funded() {
    funded(NEAR).post_reward_epoch(0, ROOT.into(), U128(2 * NEAR));
}

#[test]
#[should_panic(expected = "epochs are posted in order")]
fn epochs_go_in_order() {
    funded(NEAR).post_reward_epoch(1, ROOT.into(), U128(NEAR));
}

#[test]
#[should_panic(expected = "keeper only")]
fn only_the_keeper_posts() {
    let mut l = funded(NEAR);
    ctx_at("dev.testnet", 0, T0);
    l.post_reward_epoch(0, ROOT.into(), U128(NEAR));
}

#[test]
fn other_wnear_is_not_rewards() {
    let mut l = funded(NEAR);
    ctx_at(WNEAR, 0, T0);
    let _ = l.ft_on_transfer(id("dev.testnet"), U128(NEAR), r#"{"kind":"nope"}"#.into());
    assert_eq!(l.get_rewards_fund(), U128(NEAR), "unknown msg becomes a late credit, not rewards");
}
