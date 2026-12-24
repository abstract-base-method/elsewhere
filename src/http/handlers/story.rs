mod drafts;
use super::{games::Game, play::notify};
use crate::{access, config::services::Story, models::User};
pub use drafts::GridDraft;
use laravel::config::Section;
use laravel::{ai, auth::Authenticated, config::ai::OpenAi, crypt, db, prelude::*, time::ToSpan};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Enum)]
pub enum Mode {
    Off,
    Managed,
    Personal,
}

#[derive(db::FromRow)]
struct Profile {
    provider: Mode,
    endpoint: Option<String>,
    model: Option<String>,
    encrypted_key: Option<String>,
}
async fn profile(id: u64) -> laravel::Result<Profile> {
    Ok(
        db::query!("SELECT provider,endpoint,model,encrypted_key FROM ai_profiles WHERE player={id}")
            .select_one_as()
            .await?
            .unwrap_or(Profile {
                provider: Mode::Off,
                endpoint: None,
                model: None,
                encrypted_key: None,
            }),
    )
}

pub async fn show(user: Authenticated<User>, settings: Section<Story>) -> laravel::Result<Json<Value>> {
    let id = user.id;
    let p = profile(id).await?;
    let tokens = db::query!("SELECT COALESCE(SUM(tokens),0)::bigint FROM ai_usage WHERE player={id}")
        .scalar::<i64>()
        .await?;
    Ok(Json(
        json!({"mode":p.provider,"model":p.model,"endpoint":p.endpoint,"allowed":settings.endpoints,"tokens":tokens,"managed":settings.managed}),
    ))
}
#[laravel::input]
#[validate(authenticated)]
pub struct Configure {
    mode: Mode,
    #[validate(max_length(300))]
    endpoint: Option<String>,
    #[validate(max_length(100))]
    model: Option<String>,
    #[validate(max_length(4096))]
    key: Option<String>,
}
fn approved(settings: &Story, value: &str) -> bool {
    value.starts_with("https://") && settings.endpoints.iter().any(|endpoint| endpoint == value)
}
pub async fn update(
    user: Authenticated<User>,
    settings: Section<Story>,
    Valid(form): Valid<Configure>,
) -> laravel::Result<Json<bool>> {
    let id = user.id;
    let mode = form.mode;
    if mode != Mode::Off && !user.permissions().ai {
        return Err(laravel::abort(403));
    }
    let (endpoint, model, key) = match mode {
        Mode::Personal => {
            let url = form
                .endpoint
                .filter(|url| approved(&settings, url))
                .ok_or_else(|| laravel::abort(422))?;
            let model = form.model.ok_or_else(|| laravel::abort(422))?;
            let key = crypt::encrypt_string(&form.key.ok_or_else(|| laravel::abort(422))?)?;
            (Some(url), Some(model), Some(key))
        }
        Mode::Managed if !settings.managed => return Err(laravel::abort(403)),
        _ => (None, None, None),
    };
    db::transaction(async |_| {
        db::query!(
            "INSERT INTO ai_profiles(player,provider,endpoint,model,encrypted_key)
             VALUES({id},{mode},{endpoint},{model},{key})
             ON CONFLICT(player) DO UPDATE SET provider=EXCLUDED.provider,endpoint=EXCLUDED.endpoint,
             model=EXCLUDED.model,encrypted_key=EXCLUDED.encrypted_key"
        )
        .insert()
        .await?;
        access::record(Some(id), "AI connection", format!("{mode:?}")).await?;
        Ok(Json(true))
    })
    .await
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
pub enum Purpose {
    Personal,
    World,
    Interpret,
    Builder,
    MapDraft,
    SpriteDraft,
}
#[laravel::input]
#[validate(authenticated)]
pub struct Prompt {
    purpose: Purpose,
    game: Option<u64>,
    #[validate(required, max_length(800))]
    prompt: String,
}
pub async fn generate(
    user: Authenticated<User>,
    settings: Section<Story>,
    Valid(input): Valid<Prompt>,
) -> laravel::Result<Json<Value>> {
    let uid = user.id;
    if !user.permissions().ai {
        return Err(laravel::abort(403));
    }
    let Prompt { purpose, game, prompt } = input;
    let mut original_epoch = None;
    let draft = drafts::Draft::for_purpose(purpose);
    let (billing, context) = if let Some(kind) = draft {
        (uid, kind.instructions(&user, game).await?)
    } else if let Some(id) = game {
        let g = Game::read(id, &user).await?;
        original_epoch = Some(g.epoch);
        if purpose == Purpose::World {
            if !g.powers(&user).narrate {
                return Err(laravel::abort(403));
            }
            (
                g.owner,
                format!(
                    "As a tabletop narrator, describe the requested moment in under 80 words. No game changes. World: {}",
                    g.title
                ),
            )
        } else {
            if !g.allows() {
                return Err(laravel::abort(404));
            }
            let actor = g
                .world
                .actors
                .get(&g.world.focus(uid))
                .ok_or_else(|| laravel::abort(409))?;
            let task = if purpose == Purpose::Interpret {
                "Translate this move to exactly one word from north, south, east, west, rest, treat, defend, strike, flee, unknown. No punctuation.".to_string()
            } else {
                format!(
                    "Offer a short personal narrative, without changing outcomes. The player is a {} in {}.",
                    actor.class, g.world.regions[actor.region].name
                )
            };
            (uid, task)
        }
    } else if purpose == Purpose::Builder {
        (
            uid,
            "Write a compelling tabletop opening journal entry of at most 80 words.".into(),
        )
    } else {
        return Err(laravel::abort(422));
    };
    let p = profile(billing).await?;
    let provider = p.provider;
    let pending = if draft.is_some() {
        ai::agent(context).prompt(prompt).max_tokens(600)
    } else {
        ai::prompt(format!("{context}\nPlayer request: {prompt}")).max_tokens(220)
    }
    .timeout(15.seconds());
    let pending = match provider {
        Mode::Managed if settings.managed => pending,
        Mode::Personal => {
            let endpoint = p
                .endpoint
                .filter(|url| approved(&settings, url))
                .ok_or_else(|| laravel::abort(403))?;
            let key = crypt::decrypt_string(p.encrypted_key.as_deref().ok_or_else(|| laravel::abort(403))?)?;
            pending
                .provider(OpenAi::with_api_key(key).base_url(endpoint))
                .model(p.model.ok_or_else(|| laravel::abort(403))?)
        }
        _ => {
            return Err(laravel::abort_with(
                422,
                "This storyteller is disabled. Use the game controls or configure an AI connection.",
            ));
        }
    };
    let receipt = db::transaction(async |_| {
        let limits = db::query!(
            "SELECT overrides FROM users WHERE id={billing} AND NOT suspended
             AND (role='admin' OR COALESCE((overrides->>'ai')::boolean,true)) FOR UPDATE"
        )
        .scalar::<crate::models::Overrides>()
        .await?
        .ok_or_else(|| laravel::abort(403))?;
        let used =
            db::query!("SELECT count(*) FROM ai_usage WHERE player={billing} AND recorded_at>now()-interval '1 day'")
                .scalar::<i64>()
                .await?
                .unwrap_or(0);
        if used >= settings.daily_requests || limits.daily_requests.is_some_and(|limit| used >= i64::from(limit)) {
            return Err(laravel::abort(429));
        }
        db::query!(
            "INSERT INTO ai_usage(player,requester,game,purpose,provider)
             VALUES({billing},{uid},{game},{purpose},{provider}) RETURNING id"
        )
        .insert_returning_id()
        .await?
        .ok_or_else(|| laravel::abort(500))
    })
    .await?;
    if let Some(kind) = draft {
        let response = pending
            .output::<GridDraft>()
            .await
            .map_err(|_| laravel::abort_with(503, "No valid draft was returned. Your work is unchanged."))?;
        record_usage(receipt, response.usage.total_tokens() as i64).await?;
        return kind
            .render(response.output)
            .map(Json)
            .ok_or_else(|| laravel::abort_with(502, "The proposed grid did not match the palette or dimensions."));
    }
    let response = pending
        .await
        .map_err(|_| laravel::abort_with(503, "Narration unavailable. Play can continue."))?;
    record_usage(receipt, response.usage.total_tokens() as i64).await?;
    let text: String = response.output.chars().take(800).collect();
    if purpose == Purpose::World
        && let Some(id) = game
    {
        db::transaction(async |_| {
            let mut g = Game::lock(id, &user).await?;
            if !g.powers(&user).narrate {
                return Err(laravel::abort(403));
            }
            if Some(g.epoch) != original_epoch {
                return Err(laravel::abort_with(409, "World restored during narration."));
            }
            g.world.tell(&format!("Narrator · {text}"));
            g.persist().await?;
            access::record(Some(uid), "world narration", id).await
        })
        .await?;
        notify(id, None).await;
    }
    Ok(Json(json!({"text":text})))
}

async fn record_usage(receipt: i64, tokens: i64) -> laravel::Result<()> {
    db::query!("UPDATE ai_usage SET tokens={tokens} WHERE id={receipt}")
        .update()
        .await?;
    Ok(())
}
