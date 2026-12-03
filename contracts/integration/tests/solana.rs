//! Solana boxes in the sandbox with real wNEAR (phase 1 done_when, specs/002-solana-launch):
//! a box clears, the pool half reaches the keeper, the keeper confirms, and an unfilled Solana-only
//! bidder's refund goes to the keeper to forward to their Solana address.
mod common;
use common::*;
use near_sdk::json_types::U128;
use near_workspaces::types::NearToken;
use near_workspaces::Account;
use serde_json::{json, Value};

const SOL: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const MINT: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

async fn wnear(e: &Env, a: &Account) -> R<u128> {
    let v: U128 = e.worker.view(&e.wrap, "ft_balance_of").args_json(json!({ "account_id": a.id() })).await?.json()?;
    Ok(v.0)
}

async fn create(e: &Env, dev: &Account, ticker: &str, min_raise: u128) -> R<u64> {
    let a = json!({ "meta": { "name": ticker, "ticker": ticker, "image": "", "description": "" },
        "room_secs": 120, "min_raise": U128(min_raise), "fee_bps": 300, "split": Value::Null, "tax_window_secs": 86_400 });
    Ok(dev.call(e.lp.id(), "create_solana_box").args_json(json!({ "args": a })).deposit(NearToken::from_near(1)).max_gas().transact().await?.json()?)
}

/// `recipient: None` is a NEAR wallet bidding for itself; `Some(implicit)` is a Solana-only bidder via 1Click.
async fn bid(e: &Env, who: &Account, box_id: u64, near: u128, recipient: Option<&str>) -> R<()> {
    let msg = match recipient {
        None => json!({ "box_id": box_id, "kind": "market", "sol_to": SOL }),
        Some(r) => json!({ "box_id": box_id, "kind": "xchain", "recipient": r, "sol_to": SOL }),
    };
    let args = json!({ "receiver_id": e.lp.id(), "amount": U128(near * NEAR), "msg": msg.to_string() });
    who.call(&e.wrap, "ft_transfer_call").args_json(args).deposit(NearToken::from_yoctonear(1)).gas(TGAS_300).transact().await?.into_result()?;
    Ok(())
}

async fn close(e: &Env, box_id: u64) -> R<()> {
    let t = e.view("get_public_totals", json!({ "box_id": box_id })).await?;
    e.wait_until(t["reveal_end"].as_u64().unwrap()).await
}

#[tokio::test]
#[ignore]
async fn solana_box_releases_confirms_and_refunds_through_the_keeper() -> R<()> {
    let e = setup().await?;
    let keeper = e.user("keeper", 1).await?;
    let cfg = json!({ "config": { "keeper": keeper.id(), "max_raise": U128(100 * NEAR) } });
    e.root.call(e.lp.id(), "set_sol_config").args_json(cfg).deposit(NearToken::from_yoctonear(1)).transact().await?.into_result()?;
    let dev = e.user("dev", 0).await?;
    let (alice, relay) = (e.user("alice", 20).await?, e.user("relay", 20).await?);
    let implicit = plunk_launchpad::solana::implicit_of(SOL).unwrap().to_string();

    // Box 0 clears and its pool half (15 NEAR less the 1% fee) goes to the keeper.
    let id = create(&e, &dev, "solbox", NEAR).await?;
    bid(&e, &alice, id, 10, None).await?;
    bid(&e, &relay, id, 5, Some(&implicit)).await?;
    close(&e, id).await?;
    let before = wnear(&e, &keeper).await?;
    e.call(&alice, "open", json!({ "box_id": id })).await?;
    assert_eq!(wnear(&e, &keeper).await? - before, 15 * NEAR * 99 / 100);
    let sb = e.view("get_sol_box", json!({ "box_id": id })).await?;
    assert_eq!(sb["status"], "Released", "{sb}");

    e.call(&keeper, "confirm_solana", json!({ "box_id": id, "mint": MINT, "pool": SOL })).await?;
    assert_eq!(e.view("get_box", json!({ "id": id })).await?["phase"], "Open");
    assert_eq!(e.view("get_protocol_fees", json!({})).await?, json!(U128(15 * NEAR / 100)));
    e.call(&keeper, "mark_delivered", json!({ "box_id": id, "bid_ids": [0, 1] })).await?;

    // Box 1 misses its minimum; the Solana-only bidder's 5 NEAR goes to the keeper to forward.
    let id = create(&e, &dev, "solfail", 50 * NEAR).await?;
    bid(&e, &relay, id, 5, Some(&implicit)).await?;
    close(&e, id).await?;
    e.call(&alice, "open", json!({ "box_id": id })).await?;
    assert_eq!(e.view("get_box", json!({ "id": id })).await?["phase"], "Failed");
    let before = wnear(&e, &keeper).await?;
    let ev = e.call_events(&alice, "claim_bid", json!({ "box_id": id, "bid_id": 0 })).await?;
    assert_eq!(wnear(&e, &keeper).await? - before, 5 * NEAR);
    assert!(ev.iter().any(|x| x["event"] == "solana_payout" && x["data"][0]["sol_to"] == SOL), "events: {ev:?}");
    Ok(())
}
