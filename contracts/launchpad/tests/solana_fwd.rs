//! Solana boxes, part 4: the keeper's forward records (raise to USDC, payouts to Solana bidders).
mod common;
use common::*;
use near_sdk::json_types::U128;
use plunk_launchpad::claims::Undo;
use plunk_launchpad::solana::{implicit_of, SolConfig};
use plunk_launchpad::Launchpad;

const SOL: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const DEPOSIT: &str = "bb7907c09a47c9ee804988ca7bc87bf6a1761a5a5c070e1af42433c9f3b5f77e";

fn on() -> Launchpad {
    let mut l = lp();
    ctx_at("owner.testnet", 1, T0);
    l.set_sol_config(SolConfig { keeper: Some(id("keeper.testnet")), max_raise: U128(20 * NEAR) });
    l
}

fn keeper() {
    ctx_at("keeper.testnet", 0, T0);
}

#[test]
fn a_paid_solana_bidder_is_queued_for_forwarding() {
    let mut l = on();
    let me = id(&implicit_of(SOL).unwrap().to_string());
    ctx_at("launchpad.testnet", 0, T0);
    l.on_keeper_paid(me.clone(), SOL.into(), U128(3 * NEAR), Undo::Late, Ok(()));
    l.on_keeper_paid(me, SOL.into(), U128(NEAR), Undo::Late, Ok(()));
    let q = l.get_sol_payouts(0, 10);
    assert_eq!(q.iter().map(|p| (p.id, p.amount.0)).collect::<Vec<_>>(), vec![(0, 3 * NEAR), (1, NEAR)]);
    assert_eq!(q[0].sol_to, SOL);
    assert_eq!(l.get_sol_payouts(1, 10).len(), 1);
}

#[test]
fn note_then_finish() {
    let mut l = on();
    keeper();
    l.note_forward("box:0".into(), DEPOSIT.into());
    assert_eq!(l.get_forward("box:0".into()).unwrap().deposit, DEPOSIT);
    l.note_forward("box:0".into(), DEPOSIT.replace('b', "c"));
    l.finish_forward("box:0".into(), U128(3_071_190));
    let f = l.get_forward("box:0".into()).unwrap();
    assert_eq!((f.deposit.starts_with("cc"), f.amount_out), (true, Some(U128(3_071_190))));
}

#[test]
#[should_panic(expected = "forward already finished")]
fn a_finished_forward_cannot_be_redirected() {
    let mut l = on();
    keeper();
    l.note_forward("out:4".into(), DEPOSIT.into());
    l.finish_forward("out:4".into(), U128(1));
    l.note_forward("out:4".into(), DEPOSIT.into());
}

#[test]
#[should_panic(expected = "keeper only")]
fn only_the_keeper_notes() {
    let mut l = on();
    ctx_at("someone.testnet", 0, T0);
    l.note_forward("box:0".into(), DEPOSIT.into());
}

#[test]
#[should_panic(expected = "deposit must be a 1Click implicit account")]
fn deposit_must_be_an_implicit_account() {
    let mut l = on();
    keeper();
    l.note_forward("box:0".into(), "thief.near".into());
}

#[test]
#[should_panic(expected = "id must be box:<n> or out:<n>")]
fn ids_are_box_or_out() {
    let mut l = on();
    keeper();
    l.note_forward("x".into(), DEPOSIT.into());
}
