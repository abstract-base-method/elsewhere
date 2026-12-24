use super::games::Game;
use crate::{
    access,
    game::Blueprint,
    models::{Role, User},
};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::Serialize;

#[derive(db::FromRow, Serialize)]
pub struct Publication {
    id: u64,
    title: String,
    author: String,
    withdraw: bool,
}

pub async fn index(user: Authenticated<User>) -> laravel::Result<Json<Vec<Publication>>> {
    let uid = user.id;
    let admin = user.role == Role::Admin;
    let create = user.permissions().create;
    Ok(Json(
        db::query!(
            "SELECT p.id,p.title,u.name AS author, (p.author={uid} OR {admin}) AS withdraw
         FROM published_presets p JOIN users u ON u.id=p.author
         WHERE p.withdrawn_at IS NULL AND ({create} OR p.author={uid})
         ORDER BY p.published_at DESC"
        )
        .select_as()
        .await?,
    ))
}

pub async fn show(user: Authenticated<User>, Params(id): Params<u64>) -> laravel::Result<Json<Blueprint>> {
    if !user.permissions().create {
        return Err(laravel::abort(403));
    }
    let blueprint = db::query!("SELECT blueprint FROM published_presets WHERE id={id} AND withdrawn_at IS NULL")
        .scalar::<Blueprint>()
        .await?
        .ok_or_else(|| laravel::abort(404))?;
    Ok(Json(blueprint))
}

#[laravel::input]
#[validate(authenticated)]
pub struct PublicationChange {
    game: Option<u64>,
    withdraw: Option<u64>,
    #[validate(required, max_length(200))]
    reason: String,
}

pub async fn store(user: Authenticated<User>, Valid(form): Valid<PublicationChange>) -> laravel::Result<Json<bool>> {
    let uid = user.id;
    let reason = form.reason;
    db::transaction(async |_| {
        match (form.game, form.withdraw) {
            (Some(game), None) => {
                if !user.permissions().publish {
                    return Err(laravel::abort(403));
                }
                let g = Game::lock(game, &user).await?;
                if !g.admin(&user) {
                    return Err(laravel::abort(404));
                }
                user.lock_resources().await?;
                if let Some(limit) = user.overrides.presets {
                    let total = db::query!(
                        "SELECT count(*) FROM published_presets WHERE author={uid} AND withdrawn_at IS NULL"
                    )
                    .scalar::<i64>()
                    .await?
                    .unwrap_or_default();
                    if total >= i64::from(limit) {
                        return Err(laravel::abort_with(422, "Preset quota reached."));
                    }
                }
                let id = db::query!(
                    "INSERT INTO published_presets(source,author,title,blueprint)
                     SELECT id,{uid},title,blueprint FROM games WHERE id={game} ON CONFLICT DO NOTHING RETURNING id"
                )
                .insert_returning_id()
                .await?
                .ok_or_else(|| laravel::abort_with(409, "Already published."))?;
                access::record(Some(uid), &format!("publish preset {id} · {reason}"), game).await?;
            }
            (None, Some(id)) => {
                let admin = user.role == Role::Admin;
                if db::query!(
                    "UPDATE published_presets SET withdrawn_at=now() WHERE id={id} AND withdrawn_at IS NULL
                     AND (author={uid} OR {admin})"
                )
                .update()
                .await?
                    == 0
                {
                    return Err(laravel::abort(404));
                }
                access::record(Some(uid), &format!("withdraw preset · {reason}"), id).await?;
            }
            _ => return Err(laravel::abort(422)),
        }
        Ok(Json(true))
    })
    .await
}
