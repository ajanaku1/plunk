//! Solana boxes, part 2: open hands the pool half to the keeper; the keeper confirms the pool.
mod common;
use common::*;
use near_contract_standards::fungible_token::receiver::FungibleTokenReceiver;
use near_sdk::json_types::U128;
use near_sdk::PromiseError;
use plunk_launchpad::solana::{SolConfig, SolStatus};
use plunk_launchpad::types::Phase;
use plunk_launchpad::Launchpad;

const SOL: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const MINT: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const CLOSE: u64 = T0 + 300 * SEC;
const STUCK: u64 = CLOSE + 24 * 3_600 * SEC;

fn as_self(ts: u64) {
    ctx_at("plunk.testnet", 0, ts);
}

/// A Solana box with a 10 NEAR market bid from the dev and one from a, opened at close.
fn opened() -> Launchpad {
    let mut l = lp();
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(100 * NEAR) });
    ctx_at("dev.testnet", FEE, T0);
    l.create_solana_box(args("plunk"));
    for who in ["dev.testnet", "a.testnet"] {
        ctx_at(WNEAR, 0, T0 + SEC);
        let _ = l.ft_on_transfer(id(who), U128(10 * NEAR), format!(r#"{{"box_id":0,"kind":"market","sol_to":"{SOL}"}}"#));
    }
    ctx_at("anyone.testnet", 0, CLOSE);
    assert!(l.open(0).is_some());
    l
}

fn released() -> Launchpad {
    let mut l = opened();
    as_self(CLOSE);
    l.on_sol_released(0, U128(20 * NEAR * 99 / 100), Ok(()));
    l
}

#[test]
fn open_releases_the_pool_half_and_keeps_the_fee() {
    let l = released();
    let sb = l.get_sol_box(0).unwrap();
    assert_eq!(sb.status, SolStatus::Released);
    assert_eq!(sb.released, U128(20 * NEAR * 99 / 100));
    assert_eq!(l.get_box(0).unwrap().phase, Phase::Opening);
    assert_eq!(l.get_protocol_fees(), U128(0), "fee is booked only at confirm");
}

#[test]
fn the_dev_tax_does_not_apply() {
    let l = opened();
    let dev = &l.get_bids(0, id("dev.testnet"))[0];
    assert!(dev.tokens.0 > 0 && !dev.coins_paid, "the dev's fill is delivered, not escrowed");
    assert_eq!(l.get_box(0).unwrap().escrow.balance, U128(0));
}

#[test]
fn a_failed_release_can_be_retried() {
    let mut l = opened();
    as_self(CLOSE);
    l.on_sol_released(0, U128(1), Err(PromiseError::Failed));
    assert_eq!(l.get_sol_box(0).unwrap().status, SolStatus::Bidding);
    ctx_at("anyone.testnet", 0, CLOSE + SEC);
    let _ = l.retry_open(0);
}

#[test]
#[should_panic(expected = "the raise is with the keeper")]
fn no_second_release() {
    let mut l = released();
    ctx_at("anyone.testnet", 0, CLOSE + SEC);
    let _ = l.retry_open(0);
}

#[test]
#[should_panic(expected = "the raise is with the keeper")]
fn fail_stuck_cannot_refund_money_that_left() {
    let mut l = released();
    ctx_at("anyone.testnet", 0, STUCK);
    l.fail_stuck(0);
}

#[test]
fn fail_stuck_still_works_before_release() {
    let mut l = opened();
    ctx_at("anyone.testnet", 0, STUCK);
    l.fail_stuck(0);
    assert_eq!(l.get_box(0).unwrap().phase, Phase::Failed);
}

#[test]
fn keeper_confirms_and_the_box_opens() {
    let mut l = released();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
    let sb = l.get_sol_box(0).unwrap();
    assert_eq!((sb.status, sb.mint.as_deref()), (SolStatus::Live, Some(MINT)));
    assert_eq!(l.get_box(0).unwrap().phase, Phase::Open);
    assert_eq!(l.get_protocol_fees(), U128(20 * NEAR / 100));
}

#[test]
#[should_panic(expected = "keeper only")]
fn only_the_keeper_confirms() {
    let mut l = released();
    ctx_at("dev.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
}

#[test]
#[should_panic(expected = "raise not released")]
fn no_confirm_before_release() {
    let mut l = opened();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
}
