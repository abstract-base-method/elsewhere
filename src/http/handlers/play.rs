mod movement;
mod observation;
use super::games::{Game, decode, now, valid};
use crate::events::changed::WorldChanged;
use crate::{
    game::{Action, Id, Profile, Projection, RosterOrder, Tactic},
    models::User,
};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Serialize)]
pub struct Frame {
    focus: Id,
    roster: Value,
    theme: u8,
    title: String,
    epoch: i64,
    pub manager: bool,
    classes: Vec<String>,
    customize: bool,
    channel: String,
    view: Option<Projection>,
}

fn frame(g: &Game, user: &User, now: u64) -> laravel::Result<Json<Frame>> {
    let focus = g.world.focus(user.id);
    let view = if g.world.actors.contains_key(&focus) {
        Some(valid(g.world.projection(focus, &g.blueprint, now))?)
    } else {
        None
    };
    Ok(Json(Frame {
        focus,
        roster: g.world.roster_sheet(user.id, &g.blueprint),
        theme: g.blueprint.theme,
        title: g.title.clone(),
        epoch: g.epoch,
        manager: g.manages(user),
        classes: g.blueprint.classes.clone(),
        customize: g.blueprint.settings.customize,
        channel: format!("world.{}.{}.{}", g.id, user.id, user.generation),
        view,
    }))
}

pub async fn show(user: Authenticated<User>, Params(id): Params<u64>) -> laravel::Result<Json<Frame>> {
    observation::view(id, &user).await
}

#[laravel::input]
#[validate(authenticated)]
pub struct Command {
    #[validate(required, min_length(16), max_length(72))]
    nonce: String,
    epoch: i64,
    actor: Option<u64>,
    action: Value,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum Intent {
    Enter {
        character: String,
        class: usize,
        profile: Option<Profile>,
    },
    Company {
        company: RosterOrder,
    },
    Play(Action),
}

pub async fn command(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(input): Valid<Command>,
) -> laravel::Result<Json<Frame>> {
    let Command {
        nonce,
        epoch,
        actor,
        action,
    } = input;
    let uid = user.id;
    let intent: Intent = decode(action)?;
    match intent {
        Intent::Play(Action::Move { to }) => return movement::submit(id, &user, epoch, nonce, actor, Some(to)).await,
        Intent::Play(Action::Heartbeat) => return movement::submit(id, &user, epoch, nonce, actor, None).await,
        _ => {}
    }
    let (response, changed) = db::transaction(async |_| {
        let mut g = Game::lock(id, &user).await?;
        if !g.allows() {
            return Err(laravel::abort(404));
        }
        if epoch != g.epoch {
            return Err(laravel::abort_with(409, "World restored. Reload before acting."));
        }
        let focus = g.world.focus(uid);
        if actor.unwrap_or(uid) != focus {
            return Err(laravel::abort_with(409, "Character changed. Refresh the map."));
        }
        if g.world.owner_of(focus) != uid
            && matches!(
                intent,
                Intent::Play(
                    Action::Speak { .. }
                        | Action::Tactic {
                            order: Tactic::Consent(_) | Tactic::Delegate(_)
                        }
                )
            )
        {
            return Err(laravel::abort_with(403, "Only the owner can do this."));
        }
        if matches!(intent, Intent::Play(Action::Speak { .. }))
            && db::query!("SELECT EXISTS(SELECT 1 FROM seats WHERE game={id} AND player={uid} AND muted_until>now())")
                .scalar::<bool>()
                .await?
                .unwrap_or(false)
        {
            return Err(laravel::abort_with(403, "Chat is temporarily muted in this world."));
        }
        let time = now();
        if db::query!("INSERT INTO receipts(game,player,nonce) VALUES({id},{uid},{nonce}) ON CONFLICT DO NOTHING")
            .update()
            .await?
            == 0
        {
            return Ok((frame(&g, &user, time)?, Default::default()));
        }
        let audience = g.world.audience(&g.blueprint);
        if matches!(intent, Intent::Play(Action::Leave)) {
            g.world.tick(&g.blueprint, time);
        } else {
            g.world.tick_for_command(&g.blueprint, time);
        }
        let mut wake = std::collections::BTreeSet::new();
        match intent {
            Intent::Company { company } => wake = valid(g.world.command_roster(uid, company, &g.blueprint, time))?,
            Intent::Enter {
                character,
                class,
                profile,
            } => {
                let name = if g.blueprint.settings.customize {
                    &character
                } else {
                    &user.name
                };
                valid(
                    g.world
                        .enter_with_profile(uid, name, class, profile, &g.blueprint, time),
                )?;
            }
            Intent::Play(action) => {
                let leaving = matches!(action, Action::Leave);
                if leaving {
                    g.world.touch_company(uid, leaving, &g.blueprint, time);
                }
                if !leaving || g.world.owner_of(focus) == uid {
                    valid(g.world.act(focus, action, &g.blueprint, time))?;
                }
            }
        }
        g.persist().await?;
        let changed = audience.changed(&g.world, &g.blueprint, focus);
        wake.extend(g.world.recipients(changed, focus, uid));
        Ok((frame(&g, &user, time)?, wake))
    })
    .await?;
    if !changed.is_empty() {
        notify(id, Some(&changed)).await;
    }
    Ok(response)
}

#[derive(db::FromRow)]
struct Recipient {
    player: u64,
    generation: i64,
}

// Notifications are hints. Only a fresh, authorized read can return game content.
pub(super) async fn notify(id: u64, only: Option<&std::collections::BTreeSet<u64>>) {
    let recipients = db::query!(
        "SELECT player,generation FROM seats JOIN users ON player=users.id
         WHERE game={id} AND status IN ('player','dm') AND NOT suspended"
    )
    .select_as::<Recipient>()
    .await;
    let Ok(recipients) = recipients else {
        tracing::warn!("Cannot read recipients for {id}");
        return;
    };
    let destinations: Vec<_> = recipients
        .into_iter()
        .filter(|r| only.is_none_or(|set| set.contains(&r.player)))
        .map(|r| format!("world.{id}.{}.{}", r.player, r.generation))
        .collect();
    if !destinations.is_empty() && (WorldChanged { destinations }).dispatch().await.is_err() {
        tracing::warn!("Could not enqueue update for game {id}");
    }
}
