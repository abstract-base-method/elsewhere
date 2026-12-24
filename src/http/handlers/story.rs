mod drafts;
mod interpretation;
use super::{
    games::{Game, valid},
    play::notify,
};
use crate::{access, config::services::Story, models::User};
pub use drafts::GridDraft;
use interpretation::Interpretation;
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
    Discovery,
    Dialogue,
    Event,
    Enrich,
}
impl Purpose {
    fn publishes(self) -> bool {
        matches!(self, Self::World | Self::Event)
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Direction {
    duty: crate::game::Directive,
    line: String,
}
fn direction(reply: &str) -> laravel::Result<Json<Value>> {
    let invalid = || {
        laravel::abort_with(
            422,
            "The storyteller did not return a valid direction. Give the resident a direction manually.",
        )
    };
    let suggestion: Direction = serde_json::from_str(reply).map_err(|_| invalid())?;
    if suggestion.line.trim().is_empty() || suggestion.line.len() > 240 {
        return Err(invalid());
    }
    Ok(Json(json!({"duty":suggestion.duty,"text":suggestion.line})))
}

#[laravel::input]
#[validate(authenticated)]
pub struct Prompt {
    purpose: Purpose,
    game: Option<u64>,
    subject: Option<u16>,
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
    let Prompt {
        purpose,
        game,
        prompt,
        subject,
    } = input;
    let subject = || subject.map(usize::from).ok_or_else(|| laravel::abort(422));
    let mut original_epoch = None;
    let mut original_actor = None;
    let mut interpretation = None;
    let draft = drafts::Draft::for_purpose(purpose);
    let (billing, context) = if let Some(kind) = draft {
        (uid, kind.instructions(&user, game).await?)
    } else if let Some(id) = game {
        let g = Game::read(id, &user).await?;
        original_epoch = Some(g.epoch);
        if purpose.publishes() || purpose == Purpose::Enrich {
            if !(if purpose == Purpose::Enrich {
                g.powers(&user).intervene
            } else {
                g.powers(&user).narrate
            }) {
                return Err(laravel::abort(403));
            }
            let instruction = match purpose {
                Purpose::Enrich => {
                    let scene = valid(g.world.resident_scene(&g.blueprint, subject()?))?;
                    format!(
                        "Suggest an NPC response to this scene. Reply with one JSON object with exactly two fields. duty must be Resume, Home or Work. line must be a short greeting under 240 bytes. No markdown. NPC data: {scene}"
                    )
                }
                Purpose::Event => {
                    let event = g.world.public_scene(&g.blueprint);
                    format!(
                        "Narrate this public scene to the whole table in under 80 words. Do not change outcomes or invent hidden information. Public scene: {event}"
                    )
                }
                _ => format!(
                    "As a tabletop narrator, describe the requested moment in under 80 words. No game changes. World: {}",
                    g.title
                ),
            };
            (g.owner, instruction)
        } else {
            if !g.allows() {
                return Err(laravel::abort(404));
            }
            let actor_id = g.world.focus(uid);
            original_actor = Some(actor_id);
            let actor = g.world.actors.get(&actor_id).ok_or_else(|| laravel::abort(409))?;
            let task = match purpose {
                Purpose::Interpret => {
                    interpretation = Some(Interpretation::capture(&g, actor_id, &prompt)?);
                    concat!(
                        "Translate one action to one exact journal command. Return a single line, no explanation. ",
                        "Use north, south, east, west, rest, treat, defend, strike, flee, follow, follow NAME, ",
                        "unfollow, party create, party leave, party join NAME, revive NAME, formation POSITION, ",
                        "talk NAME, gift NAME, challenge NAME, craft, research, disguise, search, sneak, reveal, ",
                        "ability NAME, choose LABEL, inspect TARGET, interact TARGET, travel REGION, ",
                        "roll NdM, train SKILL, tune FREQUENCY or language NAME. ",
                        "Talk, gift and challenge only target residents. Follow only targets the party leader. ",
                        "POSITION is trail, left, right or rear. TARGET is here, a compass direction or column,row. ",
                        "SKILL is force, finesse or insight. FREQUENCY is 0 to 8. ",
                        "Use the requester's exact names, labels, numbers or dice. A choice or region can be ",
                        "its exact name or number starting at one. Never invent targets or translate chat, ",
                        "PvP or administration. Return unknown for unsupported, ambiguous or multiple actions."
                    )
                    .to_string()
                }
                Purpose::Discovery => {
                    let scene = valid(g.world.discovery_scene(actor_id, &g.blueprint, subject()?))?;
                    format!(
                        "Describe this visible location to the player in under 60 words. Use sensory details, no new items, secrets or outcomes. Visible scene: {scene}"
                    )
                }
                Purpose::Dialogue => {
                    let scene = valid(g.world.dialogue_scene(actor_id, &g.blueprint, subject()?))?;
                    format!(
                        "Reply in character in under 60 words based only on this encounter. No promises of game effects, clues or transactions. Resident: {scene}"
                    )
                }
                Purpose::Personal => format!(
                    "Offer a short personal narrative, without changing outcomes. The player is a {} in {}.",
                    actor.class, g.world.regions[actor.region].name
                ),
                _ => return Err(laravel::abort(422)),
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
        ai::agent(context).prompt(prompt.as_str()).max_tokens(600)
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
    if matches!(
        purpose,
        Purpose::Enrich | Purpose::Dialogue | Purpose::Discovery | Purpose::Interpret
    ) && let Some(game_id) = game
    {
        let g = Game::read(game_id, &user).await?;
        if Some(g.epoch) != original_epoch {
            return Err(laravel::abort(409));
        }
        if purpose == Purpose::Enrich {
            if !g.powers(&user).intervene {
                return Err(laravel::abort(403));
            }
            return direction(&response.output);
        }
        if !g.allows() || original_actor != Some(g.world.focus(uid)) {
            return Err(laravel::abort(404));
        }
        if let Some(original) = interpretation {
            let current = Interpretation::capture(&g, g.world.focus(uid), &prompt)?;
            let suggestion = if current == original && current.accepts(&prompt, &response.output) {
                response.output.trim()
            } else {
                "unknown"
            };
            return Ok(Json(json!({"text":suggestion})));
        }
    }
    let text: String = response.output.chars().take(800).collect();
    if purpose.publishes()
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
