//! $PLUNK rewards in the sandbox with real wNEAR (phase 4 done_when, specs/002-solana-launch):
//! two holders, one paid native NEAR on a NEAR account by signature, one relayed to Solana through
//! the keeper; a holder who bought after epoch 0's first snapshot earns only from epoch 1.
//! Roots, keys and signatures come from keeper/rewards.test.ts (same constants, throwaway seeds).
mod common;
use common::*;
use near_sdk::json_types::U128;
use near_workspaces::types::NearToken;
use near_workspaces::Account;
use plunk_launchpad::rewards::leaf;
use serde_json::{json, Value};

const A: &str = "AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9";
const B: &str = "9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu";
const ROOT_E0: &str = "0cdd744d3df2b2e3721304876f3b646782b5c677126f5b82bf223bd4a69f0025";
const ROOT_E1: &str = "4bbb9d4301cf0fbec5599c0fe0a5f61bdda8113588bfada285f999e61b811a8a";
/// A signs: epoch 0, 4 NEAR to alice.test.near. B signs: epoch 1, 3 NEAR to solana. A signs: epoch 1, 3 NEAR to alice.test.near.
const SIG_A_E0: &str = "fsHRbnRUbQjuLVK3yrLahaxVYwQqEgwdS5EhkhokUcd3ftwZkAs9xh4dmBHAwnAzTPDeakVoJk1apkpj59cNeV1";
const SIG_B_E1: &str = "3fdwRervRBBabVXXf3th5KDvqoG2reoxAsS9ykepdEemTCsCWVh6Pohc2xRinX6ZaAQ8kN6spmnNCJJTKeREdQ5t";
const SIG_A_E1: &str = "5fPY9F8KqkBgNiHNGZVRu9DatrY5nDWyx2VCYTU5cSRudaMp9zdiQiFBHFHVeESgiToMGGnypArVzLQp5Y3pivvv";

fn leaf_hex(epoch: u64, addr: &str, near: u128) -> String {
    let pk: [u8; 32] = near_sdk::bs58::decode(addr).into_vec().unwrap().try_into().unwrap();
    hex(&leaf(epoch, &pk, near * NEAR))
}

fn claim(epoch: u64, addr: &str, near: u128, proof: Vec<String>, to: Option<&Account>, sig: &str) -> Value {
    json!({ "epoch": epoch, "sol_addr": addr, "amount": U128(near * NEAR), "proof": proof, "to": to.map(|a| a.id()), "signature": sig })
}

async fn wnear(e: &Env, a: &Account) -> R<u128> {
    let v: U128 = e.worker.view(&e.wrap, "ft_balance_of").args_json(json!({ "account_id": a.id() })).await?.json()?;
    Ok(v.0)
}

#[tokio::test]
#[ignore]
async fn rewards_pay_by_signature_on_near_and_relayed_to_solana() -> R<()> {
    let e = setup().await?;
    let keeper = e.user("keeper", 20).await?;
    let cfg = json!({ "config": { "keeper": keeper.id(), "max_raise": U128(100 * NEAR) } });
    e.root.call(e.lp.id(), "set_sol_config").args_json(cfg).deposit(NearToken::from_yoctonear(1)).transact().await?.into_result()?;
    let (alice, relay) = (e.user("alice", 0).await?, e.user("relay", 1).await?);

    // The keeper funds 10 NEAR of $PLUNK fees, then posts epoch 0 (A only: B bought after the
    // first snapshot) and epoch 1 (A and B).
    let fund = json!({ "receiver_id": e.lp.id(), "amount": U128(10 * NEAR), "msg": r#"{"kind":"rewards"}"# });
    keeper.call(&e.wrap, "ft_transfer_call").args_json(fund).deposit(NearToken::from_yoctonear(1)).gas(TGAS_300).transact().await?.into_result()?;
    e.call(&keeper, "post_reward_epoch", json!({ "epoch": 0, "root": ROOT_E0, "total": U128(4 * NEAR) })).await?;
    e.call(&keeper, "post_reward_epoch", json!({ "epoch": 1, "root": ROOT_E1, "total": U128(6 * NEAR) })).await?;
    assert_eq!(e.view("get_rewards_fund", json!({})).await?, json!(U128(0)));

    // B has nothing in epoch 0, whatever it signs.
    let r = relay.call(e.lp.id(), "claim_reward").args_json(claim(0, B, 4, vec![], None, SIG_B_E1)).max_gas().transact().await?;
    assert!(format!("{:?}", r.into_result()).contains("not in this epoch's allocation"));

    // A's epoch 0 reward, submitted by a relayer, lands as native NEAR on the account A signed for.
    let before = alice.view_account().await?.balance.as_yoctonear();
    e.call(&relay, "claim_reward", claim(0, A, 4, vec![], Some(&alice), SIG_A_E0)).await?;
    assert_eq!(alice.view_account().await?.balance.as_yoctonear() - before, 4 * NEAR);
    let r = relay.call(e.lp.id(), "claim_reward").args_json(claim(0, A, 4, vec![], Some(&alice), SIG_A_E0)).max_gas().transact().await?;
    assert!(format!("{:?}", r.into_result()).contains("already claimed"));

    // A relayer can't send A's epoch 1 reward anywhere A didn't sign for.
    let proof_a = vec![leaf_hex(1, B, 3)];
    let r = relay.call(e.lp.id(), "claim_reward").args_json(claim(1, A, 3, proof_a, Some(&relay), SIG_A_E1)).max_gas().transact().await?;
    assert!(format!("{:?}", r.into_result()).contains("bad signature"));

    // B's epoch 1 reward goes to the keeper as wNEAR, queued for B's Solana address.
    let before = wnear(&e, &keeper).await?;
    let ev = e.call_events(&relay, "claim_reward", claim(1, B, 3, vec![leaf_hex(1, A, 3)], None, SIG_B_E1)).await?;
    assert_eq!(wnear(&e, &keeper).await? - before, 3 * NEAR);
    assert!(ev.iter().any(|x| x["event"] == "solana_payout" && x["data"][0]["sol_to"] == B), "events: {ev:?}");
    let payouts = e.view("get_sol_payouts", json!({ "from": 0, "limit": 10 })).await?;
    assert_eq!(payouts[0]["sol_to"], B, "{payouts}");
    Ok(())
}
