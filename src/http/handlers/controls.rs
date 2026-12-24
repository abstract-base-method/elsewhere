use super::{
    games::{Game, decode, valid},
    play::notify,
    powers::Powers,
};
use crate::{access, game::World, models::User};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(db::FromRow, Serialize)]
struct Member {
    player: u64,
    name: String,
    status: String,
    answer: String,
    powers: Option<Powers>,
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
    let powers = g.powers(&user);
    let manage = powers.moderate;
    let members = if manage || powers.intervene {
        db::query!(
            "SELECT player,name,status,CASE WHEN {manage} THEN answer ELSE '' END AS answer,
             CASE WHEN {owner} THEN powers ELSE NULL END AS powers
             FROM seats JOIN users ON users.id=player WHERE game={id} AND ({manage} OR status IN ('player','dm')) ORDER BY name"
        )
        .select_as::<Member>()
        .await?
    } else {
        vec![]
    };
    let saves = if powers.recover {
        db::query!("SELECT id,created_at::text AS stamp FROM saves WHERE game={id} ORDER BY id DESC")
            .select_as::<Save>()
            .await?
    } else {
        vec![]
    };
    let regions = powers.intervene.then(|| {
        g.world
            .regions
            .iter()
            .map(|r| json!({"name":r.name,"tiles":r.tiles}))
            .collect::<Vec<_>>()
    });
    let mut heroes = std::collections::BTreeMap::<u64, Vec<Value>>::new();
    if powers.intervene {
        for (&actor, a) in &g.world.actors {
            let player = g.world.owner_of(actor);
            heroes
                .entry(player)
                .or_default()
                .push(json!({"actor":actor,"name":a.name}));
        }
        heroes.retain(|player, _| {
            members
                .iter()
                .any(|m| m.player == *player && matches!(m.status.as_str(), "player" | "dm"))
        });
    }
    Ok(Json(json!({
        "heroes":heroes,
        "removed":powers.intervene.then(||g.world.removed_residents()),
        "residents":powers.intervene.then(||g.blueprint.settings.living.residents.iter().map(|r|json!({"name":r.name,"region":r.region,"faction":r.faction})).collect::<Vec<_>>()),
        "assignments":owner.then_some(&g.world.roster.assignments),
        "owner":owner, "ownerId":g.owner, "question":manage.then_some(g.question.as_ref()), "powers":powers, "members":members, "saves":saves, "paused":g.world.paused,
        "link":owner.then_some(&g.link), "visibility":g.visibility, "allowlist":g.allowlist,
        "blueprint":powers.build.then_some(&g.blueprint), "regions":regions, "title":g.title,
        "theme":g.blueprint.theme, "play":g.allows()
    })))
}

#[laravel::input]
#[validate(authenticated)]
pub struct Observation {
    #[validate(required, max_length(200))]
    reason: String,
}

pub async fn spectate(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(form): Valid<Observation>,
) -> laravel::Result<Json<Value>> {
    let g = Game::read(id, &user).await?;
    if !g.powers(&user).spectate {
        return Err(laravel::abort(404));
    }
    let now = super::games::now();
    let actors: Vec<_> = g
        .world
        .actors
        .iter()
        .filter(|(uid, _)| g.world.present(**uid, now, &g.blueprint))
        .map(|(_, a)| json!({"name":a.name,"region":a.region,"at":a.at,"hp":a.hp}))
        .collect();
    let regions: Vec<_> = g
        .world
        .regions
        .iter()
        .map(|r| json!({"name":r.name,"tiles":r.tiles}))
        .collect();
    access::record(Some(user.id), &format!("spectate · {}", form.reason), id).await?;
    Ok(Json(json!({"regions":regions,"actors":actors,"time":g.world.time})))
}

#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
enum Change {
    Delegate {
        player: u64,
        powers: Option<Powers>,
    },
    Allowlist {
        enabled: bool,
    },
    Assign {
        player: u64,
        preset: Option<usize>,
    },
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
        actor: Option<u64>,
        player: u64,
        region: usize,
        at: usize,
    },
    Aid {
        actor: Option<u64>,
        player: u64,
    },
    Presence {
        resident: usize,
        removed: bool,
    },
    Direct {
        resident: usize,
        duty: crate::game::Directive,
        #[serde(default)]
        faction: bool,
        line: Option<String>,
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
    pub(super) change: Value,
    #[validate(max_length(200))]
    pub(super) reason: Option<String>,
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
        change.authorize(&g, &user)?;
        let supplied_reason = input.reason.as_deref().map(str::trim).filter(|s| !s.is_empty());
        let reason = supplied_reason.ok_or_else(|| laravel::abort_with(422, "Give a reason for the change."))?;
        let action = change.apply(&mut g, &user).await?;
        access::record(Some(uid), &format!("{action} · {reason}"), id).await
    })
    .await?;
    notify(id, None).await;
    Ok(Json(true))
}

impl Change {
    fn authorize(&self, g: &Game, user: &User) -> laravel::Result<()> {
        let owner = g.admin(user);
        let powers = g.powers(user);
        let authorized = match self {
            Change::Delegate { .. } | Change::Allowlist { .. } | Change::Assign { .. } => owner,
            Change::Invite { .. } | Change::Seat { .. } => powers.moderate,
            Change::Save => powers.recover || powers.intervene,
            Change::Restore { .. } => powers.recover,
            Change::Tell { .. } => powers.narrate,
            Change::Spawn { .. } => powers.build,
            Change::Presence { .. }
            | Change::Direct { .. }
            | Change::Pause
            | Change::Aid { .. }
            | Change::Relocate { .. } => powers.intervene,
        };
        if authorized { Ok(()) } else { Err(laravel::abort(403)) }
    }

    async fn apply(self, g: &mut Game, user: &User) -> laravel::Result<String> {
        let id = g.id;
        let uid = user.id;
        let owner = g.admin(user);
        if let Change::Aid { player, actor } | Change::Relocate { player, actor, .. } = &self {
            if g.world.owner_of(actor.unwrap_or(*player)) != *player {
                return Err(laravel::abort(404));
            }
            db::query!("SELECT player FROM seats WHERE game={id} AND player={player} AND status IN ('player','dm')")
                .select_one()
                .await?
                .ok_or_else(|| laravel::abort(404))?;
        }
        let action = match self {
            Change::Delegate { player, powers } => {
                if player == g.owner || powers == Some(Powers::default()) {
                    return Err(laravel::abort(422));
                }
                let previous = db::query!(
                    "SELECT COALESCE(powers::text, 'seat defaults') AS prior FROM seats WHERE game={id} AND player={player} AND status IN ('player','dm')"
                ).scalar::<String>().await?.ok_or_else(||laravel::abort(404))?;
                db::query!("UPDATE seats SET powers={powers} WHERE game={id} AND player={player}")
                    .update()
                    .await?;
                format!("grant {player} from {previous:?} to {powers:?}")
            }
            Change::Allowlist { enabled } => {
                db::query!("UPDATE games SET allowlist={enabled} WHERE id={id}")
                    .update()
                    .await?;
                format!("allowlist {} to {enabled}", g.allowlist)
            }
            Change::Invite { email } => {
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
            Change::Assign { player, preset } => {
                if !db::query!("SELECT EXISTS(SELECT 1 FROM seats WHERE game={id} AND player={player} AND status IN ('invited','player','dm'))")
                   .scalar::<bool>().await?.unwrap_or(false) {
                    return Err(laravel::abort(404));
                }
                valid(g.world.assign(player, preset, &g.blueprint))?;
                g.persist().await?;
                format!("assign character {preset:?} to {player}")
            }
            Change::Seat { player, status } => {
                if player == uid || player == g.owner || !matches!(status.as_str(), "dm" | "player" | "blocked") {
                    return Err(laravel::abort(403));
                }
                let current = db::query!("SELECT status FROM seats WHERE game={id} AND player={player}")
                    .scalar::<String>()
                    .await?
                    .ok_or_else(|| laravel::abort(404))?;
                if !owner {
                    let protected=db::query!(
                        "SELECT EXISTS(SELECT 1 FROM seats s JOIN users u ON u.id=s.player
                         WHERE s.game={id} AND s.player={player} AND (s.status='dm' OR s.powers IS NOT NULL OR u.role='admin'))"
                    ).scalar::<bool>().await?.unwrap_or(true);
                    if protected || status == "dm" || current == "blocked" {
                        return Err(laravel::abort(403));
                    }
                }
                if status != "blocked" && !matches!(current.as_str(), "dm" | "player") {
                    g.space().await?;
                }
                db::query!("UPDATE seats SET status={status}, powers=NULL WHERE game={id} AND player={player}")
                    .update()
                    .await?;
                if status == "blocked" || current == "blocked" {
                    g.world.set_blocked(player, status == "blocked");
                    g.persist().await?;
                }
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
                let mut restored = db::query!("SELECT world FROM saves WHERE game={id} AND id={save}")
                    .scalar::<World>()
                    .await?
                    .ok_or_else(|| laravel::abort(404))?;
                #[derive(db::FromRow)]
                struct Blocked {
                    player: u64,
                }
                let blocked = db::query!("SELECT player FROM seats WHERE game={id} AND status='blocked'")
                    .select_as::<Blocked>()
                    .await?;
                restored.restore_access(blocked.into_iter().map(|b| b.player).collect());
                restored.resume_at(super::games::now());
                db::query!("UPDATE games SET world={restored},epoch=epoch+1 WHERE id={id}")
                    .update()
                    .await?;
                format!("restore {save} from epoch {}", g.epoch)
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
            Change::Aid { player, actor } => {
                let actor = actor.unwrap_or(player);
                let a = g.world.actors.get_mut(&actor).ok_or_else(|| laravel::abort(404))?;
                a.hp = 20;
                a.build.fallen = false;
                a.infected = false;
                a.supplies = a.supplies.saturating_add(3);
                g.persist().await?;
                format!("restore character {actor} of {player}")
            }
            Change::Relocate {
                player,
                actor,
                region,
                at,
            } => {
                let actor = actor.unwrap_or(player);
                if g.world.fight(actor).is_some() {
                    return Err(laravel::abort(409));
                }
                let map = g.world.regions.get_mut(region).ok_or_else(|| laravel::abort(422))?;
                map.discover(g.blueprint.seed.wrapping_add(region as u32));
                let a = g.world.actors.get_mut(&actor).ok_or_else(|| laravel::abort(404))?;
                if !g
                    .world
                    .regions
                    .get(region)
                    .and_then(|r| r.tiles.get(at))
                    .is_some_and(|t| !t.solid())
                {
                    return Err(laravel::abort(422));
                }
                a.interrupt_work(&g.blueprint.settings.living, true);
                a.resting = None;
                a.follow = None;
                a.region = region;
                a.at = at;
                g.world.observe(actor, &g.blueprint);
                g.persist().await?;
                format!("move character {actor} of {player} to {region}/{at}")
            }
            Change::Presence { resident, removed } => {
                valid(g.world.set_removed(&g.blueprint, resident, removed))?;
                g.persist().await?;
                format!("resident {resident} removed {removed}")
            }
            Change::Direct {
                resident,
                duty,
                line,
                faction,
            } => {
                let residents = &g.blueprint.settings.living.residents;
                let chosen = residents.get(resident).ok_or_else(|| laravel::abort(422))?;
                for (i, person) in residents.iter().enumerate() {
                    if i == resident || (faction && person.faction == chosen.faction) {
                        valid(g.world.direct(i, duty, line.clone()))?;
                    }
                }
                g.persist().await?;
                format!("direct resident {resident} to {duty:?} · faction {faction}")
            }
            Change::Spawn { region, at, tile } => {
                if g.blueprint.settings.adventure.entrance(region, at) {
                    return Err(laravel::abort_with(422, "A named passage uses this tile."));
                }
                valid(g.world.place(region, at, tile))?;
                g.persist().await?;
                format!("place {tile:?} at {region}/{at}")
            }
        };

        Ok(action)
    }
}
