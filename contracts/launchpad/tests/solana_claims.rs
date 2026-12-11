//! Solana boxes, part 3: refunds to Solana via the keeper, delivered coins, and the return path.
mod common;
use common::*;
use near_contract_standards::fungible_token::receiver::FungibleTokenReceiver;
use near_sdk::json_types::U128;
use near_sdk::PromiseError;
use plunk_launchpad::claims::Undo;
use plunk_launchpad::solana::{failed_refund, implicit_of, SolConfig, SolStatus};
use plunk_launchpad::types::{BoxArgs, Phase};
use plunk_launchpad::Launchpad;

const SOL: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const MINT: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const CLOSE: u64 = T0 + 300 * SEC;

fn me() -> String {
    implicit_of(SOL).unwrap().to_string()
}

fn sol_box(min_raise: u128) -> Launchpad {
    let mut l = lp();
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(100 * NEAR) });
    ctx_at("dev.testnet", FEE, T0);
    l.create_solana_box(BoxArgs { min_raise: U128(min_raise), ..args("plunk") });
    l
}

/// A Solana-only bidder: 1Click delivers for them with their implicit account as recipient.
fn xbid(l: &mut Launchpad, amount: u128) {
    ctx_at(WNEAR, 0, T0 + SEC);
    let msg = format!(r#"{{"box_id":0,"kind":"xchain","recipient":"{}","sol_to":"{SOL}"}}"#, me());
    let _ = l.ft_on_transfer(id("intents.near"), U128(amount), msg);
}

fn open(l: &mut Launchpad) {
    ctx_at("anyone.testnet", 0, CLOSE);
    let _ = l.open(0);
}

fn released() -> Launchpad {
    let mut l = sol_box(NEAR);
    xbid(&mut l, 10 * NEAR);
    xbid(&mut l, 10 * NEAR);
    open(&mut l);
    ctx_at("plunk.testnet", 0, CLOSE);
    l.on_sol_released(0, U128(20 * NEAR * 99 / 100), Ok(()));
    l
}

fn keeper_returns(l: &mut Launchpad, from: &str, amount: u128) {
    ctx_at(WNEAR, 0, CLOSE + 60 * SEC);
    let _ = l.ft_on_transfer(id(from), U128(amount), r#"{"kind":"sol_return","box_id":0}"#.into());
}

#[test]
fn a_solana_bidder_is_refunded_through_the_keeper_and_restored_if_that_fails() {
    let mut l = sol_box(50 * NEAR);
    xbid(&mut l, 10 * NEAR);
    open(&mut l);
    assert_eq!(l.get_box(0).unwrap().phase, Phase::Failed, "below the minimum raise");
    ctx_at("anyone.testnet", 0, CLOSE + SEC);
    let _ = l.claim_bid(0, 0);
    assert!(l.get_bids(0, id(&me()))[0].refund_paid);
    ctx_at("plunk.testnet", 0, CLOSE + SEC);
    l.on_keeper_paid(id(&me()), SOL.into(), U128(10 * NEAR), Undo::Refund { box_id: 0, bid_id: 0 }, Err(PromiseError::Failed));
    assert!(!l.get_bids(0, id(&me()))[0].refund_paid);
}

#[test]
fn a_return_fails_the_box_and_bidders_share_what_came_back() {
    let mut l = released();
    keeper_returns(&mut l, "keeper.testnet", 15 * NEAR);
    let sb = l.get_sol_box(0).unwrap();
    assert_eq!((sb.status, sb.returned), (SolStatus::Returned, U128(15 * NEAR)));
    let b = l.get_box(0).unwrap();
    assert_eq!(b.phase, Phase::Failed);
    let bid = &l.get_bids(0, id(&me()))[0];
    // 15 back plus the 0.2 fee never booked, split over 20 accepted: each 10 NEAR bid gets 7.6.
    assert_eq!(failed_refund(&sb, bid, &b), 76 * NEAR / 10);
}

#[test]
fn only_the_keeper_can_return() {
    let mut l = released();
    keeper_returns(&mut l, "mallory.testnet", 15 * NEAR);
    assert_eq!(l.get_sol_box(0).unwrap().status, SolStatus::Released);
    assert_eq!(l.get_late(id("mallory.testnet")), U128(15 * NEAR), "kept as a late credit, never lost");
}

#[test]
fn keeper_marks_coins_delivered_once() {
    let mut l = released();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
    l.mark_delivered(0, vec![0, 1]);
    assert!(l.get_sol_bids(0, 0, 10).iter().all(|v| v.bid.coins_paid && v.sol_to.as_deref() == Some(SOL)));
}

#[test]
#[should_panic(expected = "nothing to deliver")]
fn no_double_delivery() {
    let mut l = released();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
    l.mark_delivered(0, vec![0]);
    l.mark_delivered(0, vec![0]);
}

#[test]
#[should_panic(expected = "keeper only")]
fn only_the_keeper_marks_delivery() {
    let mut l = released();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
    ctx_at("anyone.testnet", 0, CLOSE + 60 * SEC);
    l.mark_delivered(0, vec![0]);
}

#[test]
#[should_panic(expected = "nothing to claim")]
fn coins_of_a_solana_box_are_not_claimable_on_near() {
    let mut l = released();
    ctx_at("keeper.testnet", 0, CLOSE + 60 * SEC);
    l.confirm_solana(0, MINT.into(), SOL.into());
    ctx_at("anyone.testnet", 0, CLOSE + 60 * SEC);
    let _ = l.claim_bid(0, 0);
}

#[test]
fn a_solana_bidders_late_credit_goes_out_through_the_keeper() {
    let mut l = sol_box(NEAR);
    xbid(&mut l, 150 * NEAR);
    assert_eq!(l.get_late(id(&me())), U128(150 * NEAR), "over the cap");
    ctx_at("anyone.testnet", 0, T0 + 2 * SEC);
    let _ = l.claim_late_for_solana(SOL.into());
    assert_eq!(l.get_late(id(&me())), U128(0));
    ctx_at("plunk.testnet", 0, T0 + 2 * SEC);
    l.on_keeper_paid(id(&me()), SOL.into(), U128(150 * NEAR), Undo::Late, Err(PromiseError::Failed));
    assert_eq!(l.get_late(id(&me())), U128(150 * NEAR));
}
