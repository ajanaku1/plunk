//! Solana boxes, part 1: config, creation and bids (specs/002-solana-launch/design.md).
//! A bid that can't go in is never bounced; it becomes a late credit (FR-028).
mod common;
use common::*;
use near_contract_standards::fungible_token::receiver::FungibleTokenReceiver;
use near_sdk::json_types::U128;
use plunk_launchpad::solana::{implicit_of, valid_address, SolConfig, SolStatus};
use plunk_launchpad::types::BoxArgs;
use plunk_launchpad::Launchpad;

const SOL: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const CAP: u128 = 20 * NEAR;

fn on(l: &mut Launchpad) {
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(CAP) });
}

fn sol_box() -> Launchpad {
    let mut l = lp();
    on(&mut l);
    ctx_at("dev.testnet", FEE, T0);
    l.create_solana_box(args("plunk"));
    l
}

fn bid(l: &mut Launchpad, who: &str, amount: u128, sol_to: Option<&str>) {
    ctx_at(WNEAR, 0, T0 + SEC);
    let to = sol_to.map_or(String::new(), |s| format!(r#","sol_to":"{s}""#));
    let _ = l.ft_on_transfer(id(who), U128(amount), format!(r#"{{"box_id":0,"kind":"market"{to}}}"#));
}

#[test]
fn addresses() {
    assert!(valid_address(SOL));
    assert!(!valid_address("0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl"), "not base58");
    assert!(!valid_address("abc"), "too short");
    assert_eq!(implicit_of(SOL).unwrap().as_str().len(), 64);
}

#[test]
#[should_panic(expected = "solana boxes are off")]
fn off_until_the_owner_sets_a_keeper_and_cap() {
    let mut l = lp();
    ctx_at("dev.testnet", FEE, T0);
    l.create_solana_box(args("plunk"));
}

#[test]
#[should_panic(expected = "owner only")]
fn only_the_owner_configures() {
    let mut l = lp();
    ctx_at("dev.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("dev.testnet")), max_raise: U128(CAP) });
}

#[test]
#[should_panic(expected = "a solana box has no solana share")]
fn no_mirror_share_on_a_solana_box() {
    let mut l = lp();
    on(&mut l);
    ctx_at("dev.testnet", FEE, T0);
    l.create_solana_box(BoxArgs { solana_share_bps: Some(3000), ..args("plunk") });
}

#[test]
fn creates_a_box_waiting_for_bids() {
    let l = sol_box();
    assert_eq!(l.get_box(0).unwrap().meta.ticker, "plunk");
    assert_eq!(l.get_sol_box(0).unwrap().status, SolStatus::Bidding);
}

#[test]
fn a_bid_needs_a_solana_address() {
    let mut l = sol_box();
    bid(&mut l, "a.testnet", NEAR, None);
    bid(&mut l, "b.testnet", NEAR, Some("not-an-address"));
    assert_eq!(l.get_box(0).unwrap().total_in.0, 0);
    assert_eq!(l.get_late(id("a.testnet")), U128(NEAR));
    assert_eq!(l.get_late(id("b.testnet")), U128(NEAR));
    bid(&mut l, "a.testnet", NEAR, Some(SOL));
    assert_eq!(l.get_box(0).unwrap().total_in.0, NEAR);
    assert_eq!(l.get_sol_to(0, 0).as_deref(), Some(SOL));
}

#[test]
fn the_cap_fills_and_credits_the_rest() {
    let mut l = sol_box();
    bid(&mut l, "a.testnet", 15 * NEAR, Some(SOL));
    bid(&mut l, "b.testnet", 10 * NEAR, Some(SOL));
    bid(&mut l, "c.testnet", 5 * NEAR, Some(SOL));
    assert_eq!(l.get_box(0).unwrap().total_in.0, CAP);
    assert_eq!(l.get_late(id("b.testnet")), U128(10 * NEAR));
}

#[test]
fn near_boxes_ignore_the_solana_rules() {
    let mut l = with_box();
    bid(&mut l, "a.testnet", 30 * NEAR, None);
    assert_eq!(l.get_box(0).unwrap().total_in.0, 30 * NEAR);
    assert!(l.get_sol_box(0).is_none());
    assert!(l.get_sol_to(0, 0).is_none());
}
