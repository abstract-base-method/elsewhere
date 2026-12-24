mod movement;
mod observation;
use super::games::{Game, decode, now, valid};
use crate::events::changed::WorldChanged;
use crate::{game::Action, models::User};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::Deserialize;
use serde_json::{Value, json};

fn frame(g: &Game, user: &User, now: u64) -> laravel::Result<Json<Value>> {
    let view = if g.world.actors.contains_key(&user.id) {
        Some(valid(g.world.view(user.id, &g.blueprint, now))?)
    } else {
        None
    };
    Ok(Json(json!({
     "title":g.title, "epoch":g.epoch, "manager":g.manages(user), "view":view,
     "classes":g.blueprint.classes, "customize":g.blueprint.settings.customize,
     "channel":format!("world.{}.{}.{}",g.id,user.id,user.generation),
    })))
}

pub async fn show(user: Authenticated<User>, Params(id): Params<u64>) -> laravel::Result<Json<Value>> {
    observation::view(id, &user).await
}

#[laravel::input]
#[validate(authenticated)]
pub struct Command {
    #[validate(required, min_length(16), max_length(72))]
    nonce: String,
    epoch: i64,
    action: Value,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum Intent {
    Enter { character: String, class: usize },
    Play(Action),
}

pub async fn command(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(input): Valid<Command>,
) -> laravel::Result<Json<Value>> {
    let Command { nonce, epoch, action } = input;
    let uid = user.id;
    let intent: Intent = decode(action)?;
    match intent {
        Intent::Play(Action::Move { to }) => return movement::submit(id, &user, epoch, nonce, Some(to)).await,
        Intent::Play(Action::Heartbeat) => return movement::submit(id, &user, epoch, nonce, None).await,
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
        g.world.tick(&g.blueprint, time);
        match intent {
            Intent::Enter { character, class } => {
                let name = if g.blueprint.settings.customize {
                    &character
                } else {
                    &user.name
                };
                valid(g.world.enter(uid, name, class, &g.blueprint, time))?;
            }
            Intent::Play(action) => valid(g.world.act(uid, action, &g.blueprint, time))?,
        }
        g.persist().await?;
        Ok((frame(&g, &user, time)?, audience.changed(&g.world, &g.blueprint, uid)))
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
