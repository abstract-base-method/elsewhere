use super::{controls::Control, games::decode};
use crate::{
    access,
    models::{Overrides, Role, User},
};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Serialize, db::FromRow)]
struct Account {
    id: u64,
    name: String,
    email: String,
    role: Role,
    suspended: bool,
    overrides: Option<Overrides>,
}
#[derive(Serialize, db::FromRow)]
struct Audit {
    id: u64,
    actor: Option<u64>,
    action: String,
    subject: String,
    stamp: String,
}
#[derive(Serialize, db::FromRow)]
struct Invitation {
    id: u64,
    email: String,
}
#[derive(Serialize, db::FromRow)]
struct Usage {
    player: u64,
    world: Option<u64>,
    purpose: String,
    provider: String,
    requests: i64,
    tokens: i64,
}

pub async fn index(user: Authenticated<User>) -> laravel::Result<Json<Value>> {
    let uid = user.id;
    let admin = user.role == Role::Admin;
    let permissions = user.permissions();
    if !permissions.invite && !permissions.administer {
        return Err(laravel::abort(403));
    }
    let users = if permissions.administer {
        db::query!(
            "SELECT id,name,CASE WHEN {admin} THEN email ELSE '' END AS email,role,suspended,
             CASE WHEN {admin} THEN overrides ELSE NULL END AS overrides
             FROM users WHERE {admin} OR (role='player' AND NOT COALESCE((overrides->>'administer')::boolean,false)) ORDER BY id"
        ).select_as::<Account>().await?
    } else {
        vec![]
    };
    let invites = db::query!(
        "SELECT id,email FROM invitations WHERE expires>now() AND (issuer={uid} OR {admin}) ORDER BY id DESC"
    )
    .select_as::<Invitation>()
    .await?;
    let history = if admin {
        db::query!("SELECT id,actor,action,subject,recorded_at::text AS stamp FROM audit ORDER BY id DESC LIMIT 200")
            .select_as::<Audit>()
            .await?
    } else {
        vec![]
    };
    let usage = if admin {
        db::query!(
            "SELECT player,game AS world,purpose,provider,count(*) AS requests,sum(tokens)::bigint AS tokens
             FROM ai_usage WHERE recorded_at>now()-interval '30 days' GROUP BY player,game,purpose,provider
             ORDER BY tokens DESC,player"
        )
        .select_as::<Usage>()
        .await?
    } else {
        vec![]
    };
    Ok(Json(
        json!({"users":users,"history":history,"invites":invites,"usage":usage}),
    ))
}

#[derive(Deserialize)]
#[serde(tag = "kind")]
enum Change {
    Invite {
        email: String,
        role: Role,
    },
    Revoke {
        id: u64,
    },
    Access {
        player: u64,
        role: Role,
        suspended: bool,
        reason: String,
    },
    Rules {
        player: u64,
        overrides: Overrides,
        reason: String,
    },
}

pub async fn update(user: Authenticated<User>, Valid(input): Valid<Control>) -> laravel::Result<Json<Value>> {
    let uid = user.id;
    let admin = user.role == Role::Admin;
    let permissions = user.permissions();
    if !permissions.invite && !permissions.administer {
        return Err(laravel::abort(403));
    }
    let change: Change = decode(input.change)?;
    db::transaction(async |_| {
        user.lock_resources().await?;
        match change {
            Change::Invite { email, role } => {
                if !permissions.invite || (!admin && role != Role::Player) {
                    return Err(laravel::abort(403));
                }
                if !email.contains('@') || email.len() > 254 {
                    return Err(laravel::abort(422));
                }
                if let Some(limit) = user.overrides.invitations {
                    let total = db::query!("SELECT count(*) FROM invitations WHERE issuer={uid} AND expires>now()")
                        .scalar::<i64>()
                        .await?
                        .unwrap_or_default();
                    if total >= i64::from(limit) {
                        return Err(laravel::abort_with(422, "Invitation quota reached."));
                    }
                }
                let code = access::invite(Some(uid), &email.trim().to_lowercase(), role).await?;
                return Ok(Json(json!({"code":code})));
            }
            Change::Revoke { id } => {
                if !permissions.invite
                    || db::query!("DELETE FROM invitations WHERE id={id} AND (issuer={uid} OR {admin})")
                        .delete()
                        .await?
                        == 0
                {
                    return Err(laravel::abort(404));
                }
                access::record(Some(uid), "revoke", id).await?;
            }
            Change::Access {
                player,
                role,
                suspended,
                reason,
            } => {
                if !permissions.administer {
                    return Err(laravel::abort(403));
                }
                let old = target(uid, player, &reason).await?;
                if !admin
                    && (old.role != Role::Player
                        || role != Role::Player
                        || old.overrides.is_some_and(|p| p.administer == Some(true)))
                {
                    return Err(laravel::abort(403));
                }
                db::query!(
                    "UPDATE users SET suspended={suspended},role={role},generation=generation+1,
                     overrides=CASE WHEN role={role} THEN overrides ELSE jsonb_build_object() END WHERE id={player}"
                )
                .update()
                .await?;
                if suspended || old.role != role {
                    db::query!("DELETE FROM invitations WHERE issuer={player}")
                        .delete()
                        .await?;
                }
                let action = format!("{:?}/{} to {role:?}/{suspended} · {reason}", old.role, old.suspended);
                access::record(Some(uid), &action, player).await?;
            }
            Change::Rules {
                player,
                overrides,
                reason,
            } => {
                user.require_admin()?;
                let old = target(uid, player, &reason).await?;
                if old.role == Role::Admin {
                    return Err(laravel::abort(403));
                }
                db::query!("UPDATE users SET overrides={overrides},generation=generation+1 WHERE id={player}")
                    .update()
                    .await?;
                if overrides.invite != Some(true) {
                    db::query!("DELETE FROM invitations WHERE issuer={player}")
                        .delete()
                        .await?;
                }
                let action = format!("permissions {:?} to {overrides:?} · {reason}", old.overrides);
                access::record(Some(uid), &action, player).await?;
            }
        }
        Ok(Json(json!({})))
    })
    .await
}

async fn target(uid: u64, player: u64, reason: &str) -> laravel::Result<Account> {
    if uid == player || reason.trim().is_empty() || reason.len() > 200 {
        return Err(laravel::abort(422));
    }
    db::query!("SELECT id,name,email,role,suspended,overrides FROM users WHERE id={player} FOR UPDATE")
        .select_one_as()
        .await?
        .ok_or_else(|| laravel::abort(404))
}
