use super::{
    games::{Game, decode, valid},
    play::notify,
};
use crate::{
    access,
    game::World,
    models::{Role, User},
};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(db::FromRow, Serialize)]
struct Member {
    player: u64,
    name: String,
    status: String,
    answer: String,
}
#[derive(db::FromRow, Serialize)]
struct Save {
    id: u64,
    stamp: String,
}

pub async fn show(user: Authenticated<User>, Params(id): Params<u64>) -> laravel::Result<Json<Value>> {
    let g = Game::read(id, &user).await?;
    if !g.manages(&user) {
        return Err(laravel::abort(404));
    }
    let owner = g.admin(&user);
    let members = db::query!(
        "SELECT player,name,status,CASE WHEN {owner} THEN answer ELSE '' END AS answer
         FROM seats JOIN users ON users.id=player WHERE game={id}"
    )
    .select_as::<Member>()
    .await?;
    let saves = db::query!("SELECT id,created_at::text AS stamp FROM saves WHERE game={id} ORDER BY id DESC")
        .select_as::<Save>()
        .await?;
    Ok(Json(json!({
        "owner": owner, "members": members, "saves": saves, "paused": g.world.paused,
        "link": owner.then_some(g.link), "visibility": g.visibility,
        "blueprint": g.blueprint, "title": g.title
    })))
}
#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
enum Change {
    Invite {
        email: String,
    },
    Seat {
        player: u64,
        status: String,
    },
    Save,
    Restore {
        save: u64,
    },
    Pause,
    Tell {
        text: String,
    },
    Relocate {
        player: u64,
        region: usize,
        at: usize,
    },
    Aid {
        player: u64,
    },
    Spawn {
        region: usize,
        at: usize,
        tile: crate::game::Tile,
    },
}
#[laravel::input]
#[validate(authenticated)]
pub struct Control {
    change: Value,
}
pub async fn update(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(input): Valid<Control>,
) -> laravel::Result<Json<bool>> {
    let uid = user.id;
    let change: Change = decode(input.change)?;
    db::transaction(async |_| {
        let mut g = Game::lock(id, &user).await?;
        if !g.manages(&user) {
            return Err(laravel::abort(404));
        }
        let action = match change {
            Change::Invite { email } => {
                if !g.admin(&user) {
                    return Err(laravel::abort(403));
                }
                let email = email.to_lowercase();
                let player = db::query!("SELECT id FROM users WHERE email={email} AND NOT suspended")
                    .scalar::<u64>()
                    .await?
                    .ok_or_else(|| laravel::abort_with(422, "No active account."))?;
                if db::query!(
                    "INSERT INTO seats(game,player,status) VALUES({id},{player},'invited') ON CONFLICT DO NOTHING"
                )
                .update()
                .await?
                    == 0
                {
                    return Err(laravel::abort_with(422, "Account already listed."));
                }
                format!("game invitation {player}")
            }
            Change::Seat { player, status } => {
                if !g.admin(&user) || player == g.owner || !matches!(status.as_str(), "dm" | "player" | "blocked") {
                    return Err(laravel::abort(403));
                }
                let current = db::query!("SELECT status FROM seats WHERE game={id} AND player={player}")
                    .scalar::<String>()
                    .await?
                    .ok_or_else(|| laravel::abort(404))?;
                if status != "blocked" && !matches!(current.as_str(), "dm" | "player") {
                    g.space().await?;
                }
                db::query!("UPDATE seats SET status={status} WHERE game={id} AND player={player}")
                    .update()
                    .await?;
                format!("seat {player} from {current} to {status}")
            }
            Change::Save => {
                db::query!(
                    "INSERT INTO saves(game,world,blueprint) SELECT id,world,blueprint FROM games WHERE id={id}"
                )
                .insert()
                .await?;
                "snapshot".into()
            }
            Change::Restore { save } => {
                if !g.admin(&user) {
                    return Err(laravel::abort(403));
                }
                let mut restored = db::query!("SELECT world FROM saves WHERE game={id} AND id={save}")
                    .scalar::<World>()
                    .await?
                    .ok_or_else(|| laravel::abort(404))?;
                restored.resume_at(super::games::now());
                db::query!("UPDATE games SET world={restored},epoch=epoch+1 WHERE id={id}")
                    .update()
                    .await?;
                format!("restore {save}")
            }
            Change::Pause => {
                g.world.paused = !g.world.paused;
                g.world.resume_at(super::games::now());
                g.persist().await?;
                format!("pause {}", g.world.paused)
            }
            Change::Tell { text } => {
                if text.trim().is_empty() || text.len() > 500 {
                    return Err(laravel::abort(422));
                }
                g.world.tell(&format!("Notice · {text}"));
                g.persist().await?;
                "broadcast".into()
            }
            Change::Aid { player } => {
                let a = g.world.actors.get_mut(&player).ok_or_else(|| laravel::abort(404))?;
                a.hp = 20;
                a.infected = false;
                a.supplies = a.supplies.saturating_add(3);
                g.persist().await?;
                format!("restore character {player}")
            }
            Change::Relocate { player, region, at } => {
                if g.world.fight(player).is_some() {
                    return Err(laravel::abort(409));
                }
                let a = g.world.actors.get_mut(&player).ok_or_else(|| laravel::abort(404))?;
                if !g
                    .world
                    .regions
                    .get(region)
                    .and_then(|r| r.tiles.get(at))
                    .is_some_and(|t| !t.solid())
                {
                    return Err(laravel::abort(422));
                }
                a.region = region;
                a.at = at;
                g.world.observe(player, &g.blueprint);
                g.persist().await?;
                format!("move {player} to {region}/{at}")
            }
            Change::Spawn { region, at, tile } => {
                valid(g.world.place(region, at, tile))?;
                g.persist().await?;
                format!("place {tile:?} at {region}/{at}")
            }
        };
        access::record(Some(uid), &action, id).await
    })
    .await?;
    notify(id, None).await;
    Ok(Json(true))
}

#[derive(Serialize, db::FromRow)]
struct Account {
    id: u64,
    name: String,
    email: String,
    role: Role,
    suspended: bool,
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

pub async fn index(user: Authenticated<User>) -> laravel::Result<Json<Value>> {
    user.require_admin()?;
    let users = db::query!("SELECT id,name,email,role,suspended FROM users ORDER BY id")
        .select_as::<Account>()
        .await?;
    let invites = db::query!("SELECT id,email FROM invitations WHERE expires>now() ORDER BY id DESC")
        .select_as::<Invitation>()
        .await?;
    let history =
        db::query!("SELECT id,actor,action,subject,recorded_at::text AS stamp FROM audit ORDER BY id DESC LIMIT 200")
            .select_as::<Audit>()
            .await?;
    Ok(Json(json!({"users":users,"history":history,"invites":invites})))
}
#[derive(Deserialize)]
#[serde(tag = "kind")]
enum AdminChange {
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
}
pub async fn admin(user: Authenticated<User>, Valid(input): Valid<Control>) -> laravel::Result<Json<Value>> {
    user.require_admin()?;
    let uid = Some(user.id);
    let change: AdminChange = decode(input.change)?;
    db::transaction(async |_| {
        match change {
            AdminChange::Invite { email, role } => {
                if !email.contains('@') || email.len() > 254 {
                    return Err(laravel::abort(422));
                }
                let code = access::invite(uid, &email.trim().to_lowercase(), role).await?;
                return Ok(Json(json!({"code":code})));
            }
            AdminChange::Revoke { id } => {
                db::query!("DELETE FROM invitations WHERE id={id}").delete().await?;
                access::record(uid, "revoke", id).await?;
            }
            AdminChange::Access {
                player,
                role,
                suspended,
                reason,
            } => {
                if user.id == player || reason.trim().is_empty() || reason.len() > 200 {
                    return Err(laravel::abort(422));
                }
                let old = db::query!("SELECT id,name,email,role,suspended FROM users WHERE id={player} FOR UPDATE")
                    .select_one_as::<Account>()
                    .await?
                    .ok_or_else(|| laravel::abort(404))?;
                db::query!(
                    "UPDATE users SET suspended={suspended},role={role},generation=generation+1 WHERE id={player}"
                )
                .update()
                .await?;
                access::record(
                    uid,
                    &format!("{:?}/{} to {role:?}/{suspended} · {reason}", old.role, old.suspended),
                    player,
                )
                .await?;
            }
        }
        Ok(Json(json!({})))
    })
    .await
}
