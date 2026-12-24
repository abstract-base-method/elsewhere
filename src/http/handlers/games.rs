use super::powers::Powers;
use crate::{
    access,
    game::{Blueprint, Outcome, World},
    models::{Role, User},
};
use laravel::auth::Authenticated;
use laravel::{
    db,
    hash::{self, Password, PasswordHash},
    prelude::*,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{SystemTime, UNIX_EPOCH};

pub(super) fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
pub(super) fn valid<T>(outcome: Outcome<T>) -> laravel::Result<T> {
    outcome.map_err(|e| laravel::abort_with(422, e))
}

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Enum)]
pub enum Visibility {
    Public,
    Request,
    Private,
    Unlisted,
}
#[derive(db::FromRow, Serialize)]
pub struct Listing {
    id: u64,
    title: String,
    visibility: Visibility,
    capacity: i32,
    theme: i32,
    players: i64,
    seat: Option<String>,
    manager: bool,
    question: Option<String>,
    protected: bool,
    allowlist: bool,
}
pub async fn index(user: Authenticated<User>) -> laravel::Result<Json<Vec<Listing>>> {
    let uid = user.id;
    let admin = user.role == Role::Admin;
    Ok(Json(db::query!("SELECT g.id,g.title,g.visibility,g.capacity,(g.blueprint->>'theme')::int AS theme,
 (SELECT count(*) FROM seats WHERE game=g.id AND status IN ('player','dm')) AS players,s.status AS seat,
 (g.owner={uid} OR {admin} OR coalesce(s.status='dm',false) OR s.powers IS NOT NULL) AS manager,g.allowlist,g.question,g.passcode IS NOT NULL AS protected
 FROM games g LEFT JOIN seats s ON s.game=g.id AND s.player={uid}
 WHERE (g.visibility IN ('Public','Request') OR s.status IS NOT NULL OR {admin}) AND (s.status IS DISTINCT FROM 'blocked' OR {admin})
 ORDER BY g.updated_at DESC").select_as().await?))
}

#[laravel::input]
#[validate(authenticated)]
pub struct CreateGame {
    #[validate(required, max_length(80))]
    title: String,
    visibility: Visibility,
    #[validate(min_value(0))]
    capacity: i32,
    allowlist: Option<bool>,
    passcode: Option<Password>,
    #[validate(max_length(180))]
    question: Option<String>,
    blueprint: Value,
}

pub async fn store(user: Authenticated<User>, Valid(form): Valid<CreateGame>) -> laravel::Result<Json<u64>> {
    if !user.permissions().create {
        return Err(laravel::abort(403));
    }
    let CreateGame {
        title,
        visibility,
        capacity,
        allowlist,
        passcode,
        question,
        blueprint,
    } = form;
    let allowlist = allowlist.unwrap_or(false);
    if question
        .as_ref()
        .is_some_and(|text| text.lines().count() > 5 || text.lines().any(|line| line.trim().is_empty()))
    {
        return Err(laravel::abort_with(422, "Use up to five questions, one per line."));
    }
    if user
        .overrides
        .players
        .is_some_and(|max| capacity == 0 || capacity as u32 > max)
    {
        return Err(laravel::abort_with(422, "Use a capacity within your account limit."));
    }
    let blueprint: Blueprint = decode(blueprint)?;
    valid(blueprint.validate())?;
    let passcode = match passcode {
        Some(p) => Some(hash::make(&p).await?),
        None => None,
    };
    let world = World::new(&blueprint, now());
    let uid = user.id;
    let link = laravel::str::random(40);
    db::transaction(async |_| {
        user.lock_resources().await?;
        if let Some(limit) = user.overrides.worlds {
            let count = db::query!("SELECT count(*) FROM games WHERE owner={uid}")
                .scalar::<i64>().await?.unwrap_or_default();
            if count >= i64::from(limit) {
                return Err(laravel::abort_with(422, "World quota reached."));
            }
        }
        let id = db::query!(
            "INSERT INTO games(owner,title,visibility,capacity,passcode,question,blueprint,world,link,allowlist)
             VALUES({uid},{title},{visibility},{capacity},{passcode},{question},{blueprint},{world},{link},{allowlist}) RETURNING id"
        )
        .insert_returning_id()
        .await?
        .ok_or_else(|| laravel::abort(500))? as u64;
        db::query!("INSERT INTO seats(game,player,status) VALUES({id},{uid},'dm')")
            .insert()
            .await?;
        access::record(Some(uid), "create game", id).await?;
        Ok(Json(id))
    })
    .await
}

#[derive(db::FromRow)]
pub(super) struct Game {
    pub id: u64,
    pub owner: u64,
    pub title: String,
    pub epoch: i64,
    pub link: String,
    pub blueprint: Blueprint,
    pub world: World,
    pub seat: Option<String>,
    pub grants: Option<Powers>,
    pub allowlist: bool,
    pub visibility: Visibility,
    capacity: i32,
    passcode: Option<PasswordHash>,
    pub question: Option<String>,
}
impl Game {
    pub fn admin(&self, u: &User) -> bool {
        self.owner == u.id || u.role == Role::Admin
    }
    pub fn manages(&self, u: &User) -> bool {
        self.powers(u) != Powers::default()
    }
    pub fn allows(&self) -> bool {
        matches!(self.seat.as_deref(), Some("dm" | "player"))
    }
    pub async fn read(id: u64, user: &User) -> laravel::Result<Self> {
        let uid = user.id;
        let generation = user.generation;
        db::query!(
            "SELECT g.*, s.status AS seat, s.powers AS grants
             FROM games g LEFT JOIN seats s ON s.game=g.id AND s.player={uid}
             WHERE g.id={id}
             AND EXISTS (SELECT 1 FROM users WHERE id={uid} AND NOT suspended AND generation={generation})"
        )
        .select_one_as()
        .await?
        .ok_or_else(|| laravel::abort(404))
    }

    // Writers take the lock first. A second statement sees membership changes committed
    // while waiting, including a concurrent block, under PostgreSQL READ COMMITTED.
    pub async fn lock(id: u64, user: &User) -> laravel::Result<Self> {
        db::query!("SELECT id FROM games WHERE id={id} FOR UPDATE")
            .scalar::<u64>()
            .await?
            .ok_or_else(|| laravel::abort(404))?;
        Self::read(id, user).await
    }
    pub async fn space(&self) -> laravel::Result<()> {
        let id = self.id;
        if self.capacity != 0
            && db::query!("SELECT count(*) FROM seats WHERE game={id} AND status IN ('player','dm')")
                .scalar::<i64>()
                .await?
                .unwrap_or_default()
                >= self.capacity as i64
        {
            return Err(laravel::abort_with(409, "This game is full."));
        }
        Ok(())
    }
    pub async fn persist(&self) -> laravel::Result<()> {
        let id = self.id;
        let world = &self.world;
        db::query!("UPDATE games SET world={world},updated_at=now() WHERE id={id}")
            .update()
            .await?;
        Ok(())
    }
}
#[laravel::input]
#[validate(authenticated)]
pub struct Join {
    link: Option<String>,
    passcode: Option<Password>,
    #[validate(max_length(500))]
    answer: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct Link {
    #[validate(required, max_length(40))]
    link: String,
}

// Only disclose an unlisted world's application to an authenticated link holder.
pub async fn admission(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(form): Valid<Link>,
) -> laravel::Result<Json<Value>> {
    let g = Game::read(id, &user).await?;
    if g.visibility != Visibility::Unlisted
        || g.link != form.link
        || g.seat.as_deref() == Some("blocked")
        || (g.allowlist && g.seat.is_none())
    {
        return Err(laravel::abort(404));
    }
    Ok(Json(serde_json::json!({
        "id":id, "title":g.title, "protected":g.passcode.is_some(), "question":g.question, "seat":g.seat
    })))
}

pub async fn join(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(form): Valid<Join>,
) -> laravel::Result<Json<String>> {
    let uid = user.id;
    db::transaction(async |_| {
        let g = Game::lock(id, &user).await?;
        if g.allows() {
            return Ok(Json("player".into()));
        }
        let invited = g.seat.as_deref() == Some("invited");
        if g.seat.as_deref() == Some("blocked")
            || (!invited && g.allowlist)
            || (!invited
                && match g.visibility {
                    Visibility::Private => true,
                    Visibility::Unlisted => form.link.as_ref() != Some(&g.link),
                    _ => false,
                })
        {
            return Err(laravel::abort(404));
        }
        if !invited {
            if let Some(hash) = g.passcode.as_ref() {
                let Some(password) = form.passcode.as_ref() else {
                    return Err(laravel::abort(403));
                };
                if !hash::check(password, hash).await {
                    return Err(laravel::abort(403));
                }
            }
            if let Some(questions) = &g.question {
                let answer = form.answer.as_deref().unwrap_or_default();
                if answer.lines().count() != questions.lines().count()
                    || answer.lines().any(|line| line.trim().is_empty())
                {
                    return Err(laravel::abort_with(422, "Please answer each admission question."));
                }
            }
        }
        g.space().await?;
        let status = if !invited && g.visibility == Visibility::Request {
            "pending"
        } else {
            "player"
        };
        let answer = form.answer.as_deref().unwrap_or_default();
        db::query!(
            "INSERT INTO seats(game,player,status,answer) VALUES({id},{uid},{status},{answer})
 ON CONFLICT(game,player) DO UPDATE SET status=EXCLUDED.status,answer=EXCLUDED.answer"
        )
        .insert()
        .await?;
        access::record(Some(uid), status, id).await?;
        Ok(Json(status.to_owned()))
    })
    .await
}
pub(super) fn decode<T: serde::de::DeserializeOwned>(value: Value) -> laravel::Result<T> {
    serde_json::from_value(value).map_err(|_| laravel::abort_with(422, "Invalid command or blueprint."))
}
