use super::games::{Game, now};
use crate::{access, models::User};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};

fn require_moderator(user: &User) -> laravel::Result<()> {
    if user.permissions().moderate && !user.suspended {
        Ok(())
    } else {
        Err(laravel::abort(403))
    }
}

#[laravel::input]
#[validate(authenticated)]
pub struct Complaint {
    target: Option<u64>,
    #[validate(required, max_length(600))]
    detail: String,
}

pub async fn store(
    user: Authenticated<User>,
    Params(game): Params<u64>,
    Valid(input): Valid<Complaint>,
) -> laravel::Result<Json<bool>> {
    let reporter = user.id;
    db::transaction(async |_| {
        let g = Game::lock(game, &user).await?;
        if !g.allows() || !g.world.actors.contains_key(&reporter) {
            return Err(laravel::abort(404));
        }
        let Complaint { target, detail } = input;
        if let Some(id) = target
            && !g.world.can_identify(g.world.focus(reporter), id, &g.blueprint, now())
        {
            return Err(laravel::abort(404));
        }
        let target = target.map(|actor| g.world.owner_of(actor));
        if target == Some(reporter) {
            return Err(laravel::abort(422));
        }
        let report = db::query!(
            "INSERT INTO reports(game,reporter,target,detail) VALUES ({game},{reporter},{target},{detail}) RETURNING id"
        )
        .insert_returning_id()
        .await?
        .ok_or_else(|| laravel::abort(500))?;
        access::record(Some(reporter), "file report", report).await?;
        Ok(Json(true))
    })
    .await
}

#[derive(Serialize, db::FromRow)]
pub struct Report {
    id: u64,
    game: u64,
    title: String,
    reporter: u64,
    target: Option<u64>,
    detail: String,
    stamp: String,
}

pub async fn index(user: Authenticated<User>) -> laravel::Result<Json<Vec<Report>>> {
    require_moderator(&user)?;
    let reviewer = user.id;
    Ok(Json(
        db::query!(
            "SELECT r.id, r.game, g.title, r.reporter, r.target, r.detail, r.created_at::text AS stamp
        FROM reports r JOIN games g ON g.id=r.game
        WHERE r.reviewed_by IS NULL AND r.reporter<>{reviewer} AND r.target IS DISTINCT FROM {reviewer}
        ORDER BY r.id LIMIT 100"
        )
        .select_as()
        .await?,
    ))
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Enum)]
pub enum Decision {
    Close,
    Mute,
}

#[laravel::input]
#[validate(authenticated)]
pub struct Review {
    decision: Decision,
    #[validate(required, max_length(200))]
    reason: String,
}

#[derive(db::FromRow)]
struct Subject {
    game: u64,
    target: Option<u64>,
}

pub async fn update(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(input): Valid<Review>,
) -> laravel::Result<Json<bool>> {
    require_moderator(&user)?;
    let reviewer = user.id;
    let Review { decision, reason } = input;
    db::transaction(async |_| {
        let Subject { game, target } = db::query!(
            "SELECT game,target FROM reports WHERE id={id} AND reviewed_by IS NULL
             AND reporter<>{reviewer} AND target IS DISTINCT FROM {reviewer} FOR UPDATE"
        )
        .select_one_as()
        .await?
        .ok_or_else(|| laravel::abort(404))?;
        if matches!(decision, Decision::Mute) {
            let target = target.ok_or_else(|| laravel::abort(422))?;
            if db::query!(
                "UPDATE seats s SET muted_until=now()+interval '24 hours' FROM users u
                 WHERE s.game={game} AND s.player={target} AND u.id=s.player AND u.role NOT IN ('admin','moderator')
                 AND NOT COALESCE((u.overrides->>'moderate')::boolean,false)
                 AND s.status='player'"
            ).update().await? == 0 {
                return Err(laravel::abort_with(403, "Escalate staff or DM incidents to a server administrator."));
            }
        }
        db::query!(
            "UPDATE reports SET reviewed_by={reviewer},decision={decision},reason={reason},reviewed_at=now() WHERE id={id}"
        ).update().await?;
        access::record(Some(reviewer), &format!("review {decision:?} in game {game} · {reason}"), id).await?;
        Ok(Json(true))
    }).await
}
