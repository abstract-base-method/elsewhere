//! Group simultaneous steps into one game transaction. There is no process-local
//! state authority. Different server processes still serialize through PostgreSQL.
use super::*;
use std::collections::{BTreeSet, HashMap};
use std::sync::{Arc, LazyLock, Mutex, Weak};
use tokio::sync::{Mutex as Gate, oneshot};
use tokio::time::{Duration, sleep};

struct Step {
    actor: Option<u64>,
    player: u64,
    generation: i64,
    epoch: i64,
    nonce: String,
    destination: Option<usize>,
    reply: oneshot::Sender<laravel::Result<Snapshot>>,
}

struct Snapshot {
    game: Arc<Game>,
    director: bool,
    at: u64,
}

#[derive(Default)]
struct Line {
    queued: Mutex<Vec<Step>>,
    writer: Gate<()>,
}

fn line(id: u64) -> Arc<Line> {
    static LINES: LazyLock<Mutex<HashMap<u64, Weak<Line>>>> = LazyLock::new(Mutex::default);
    let mut lines = LINES.lock().unwrap();
    if let Some(line) = lines.get(&id).and_then(Weak::upgrade) {
        return line;
    }
    lines.retain(|_, value| value.strong_count() > 0);
    let line = Arc::new(Line::default());
    lines.insert(id, Arc::downgrade(&line));
    line
}

pub(super) async fn submit(
    id: u64,
    user: &User,
    epoch: i64,
    nonce: String,
    actor: Option<u64>,
    destination: Option<usize>,
) -> laravel::Result<Json<Frame>> {
    let line = line(id);
    let (reply, mut receive) = oneshot::channel();
    {
        let mut pending = line.queued.lock().unwrap();
        if pending.len() >= 1024 {
            return Err(laravel::abort(503));
        }
        pending.push(Step {
            actor,
            player: user.id,
            generation: user.generation,
            epoch,
            nonce,
            destination,
            reply,
        });
    }
    // Every waiter can take over if the previous request disconnects before draining.
    let snapshot = loop {
        tokio::select! {
            biased;
            result = &mut receive => break result.map_err(|_| laravel::abort(503))??,
            guard = line.writer.lock() => {
                sleep(Duration::from_millis(16)).await;
                // Let the rest of a simultaneous crowd join one commit.
                // Isolated steps keep the short initial window.
                if line.queued.lock().unwrap().len() >= 8 {
                    sleep(Duration::from_millis(32)).await;
                }
                let mut steps = std::mem::take(&mut *line.queued.lock().unwrap());
                steps.retain(|s| !s.reply.is_closed());
                if !steps.is_empty() {
                    let result = commit(id, &steps).await?;
                    let game = Arc::new(result.game);
                    for (step, decision) in steps.into_iter().zip(result.decisions) {
                        let _ = step.reply.send(decision.map(|director| Snapshot {
                            game: game.clone(), director, at: result.at,
                        }));
                    }
                    drop(guard);
                    if !result.changed.is_empty() {
                        notify(id, Some(&result.changed)).await;
                    }
                }
            }
        }
    };
    let mut response = frame(&snapshot.game, user, snapshot.at)?;
    response.0.manager = snapshot.director || snapshot.game.admin(user);
    Ok(response)
}

struct Batch {
    game: Game,
    at: u64,
    decisions: Vec<laravel::Result<bool>>,
    changed: BTreeSet<u64>,
}

#[derive(db::FromRow)]
struct Grant {
    player: u64,
    generation: i64,
    director: bool,
    nonce: String,
    replay: bool,
}

async fn commit(id: u64, steps: &[Step]) -> laravel::Result<Batch> {
    let requested = json!(
        steps
            .iter()
            .map(|s| json!({"player":s.player,"nonce":s.nonce}))
            .collect::<Vec<_>>()
    );
    db::transaction(async |_| {
        let mut game =
            db::query!("SELECT g.*,NULL::text AS seat, NULL::jsonb AS grants FROM games g WHERE id={id} FOR UPDATE")
                .select_one_as::<Game>()
                .await?
                .ok_or_else(|| laravel::abort(404))?;
        let grants = db::query!(
            "SELECT s.player, u.generation, (s.status='dm' OR s.powers IS NOT NULL) AS director, r.nonce,
                    c.nonce IS NOT NULL AS replay
             FROM jsonb_to_recordset({requested}::jsonb) AS r(player bigint,nonce text)
             JOIN seats s ON s.game={id} AND s.player=r.player AND s.status IN ('player','dm')
             JOIN users u ON u.id=s.player AND NOT u.suspended
             LEFT JOIN receipts c ON c.game=s.game AND c.player=s.player AND c.nonce=r.nonce"
        )
        .select_as::<Grant>()
        .await?;
        let grants: HashMap<_, _> = grants.iter().map(|g| ((g.player, g.nonce.as_str()), g)).collect();
        let at = now();
        let before = game.world.audience(&game.blueprint);
        let mut advanced = false;
        let mut claimed = BTreeSet::new();
        let mut updated = false;
        let mut responses = BTreeSet::new();
        let mut decisions = Vec::with_capacity(steps.len());
        for step in steps {
            let key = (step.player, step.nonce.as_str());
            let Some(grant) = grants.get(&key).filter(|g| g.generation == step.generation) else {
                decisions.push(Err(laravel::abort(404)));
                continue;
            };
            if step.epoch != game.epoch {
                decisions.push(Err(laravel::abort_with(409, "World restored. Reload before acting.")));
                continue;
            }
            let uid = game.world.focus(step.player);
            if step.actor.unwrap_or(step.player) != uid {
                decisions.push(Err(laravel::abort_with(409, "Character changed. Refresh the map.")));
                continue;
            }
            if !grant.replay && !claimed.contains(&key) {
                if !advanced {
                    game.world.tick_for_command(&game.blueprint, at);
                    advanced = true;
                }
                let action = step.destination.map_or(Action::Heartbeat, |to| Action::Move { to });

                // A rejected step may have updated its actor's cooldown. Other actors
                // only change on success. Keep each request isolated inside the batch.
                let original = game.world.actors.get(&uid).cloned();
                if let Err(error) = game.world.act(uid, action, &game.blueprint, at) {
                    if let Some(actor) = original {
                        game.world.actors.insert(uid, actor);
                    }
                    decisions.push(Err(laravel::abort_with(422, error)));
                    continue;
                }
                if step.destination.is_none() {
                    game.world.touch_company(step.player, false, &game.blueprint, at);
                }
                updated = true;
                if step.destination.is_some() {
                    claimed.insert(key);
                }
            }
            responses.insert(step.player);
            decisions.push(Ok(grant.director));
        }
        if !claimed.is_empty() {
            let receipts = json!(
                claimed
                    .into_iter()
                    .map(|(player, nonce)| json!({"player":player,"nonce":nonce}))
                    .collect::<Vec<_>>()
            );
            db::query!(
                "INSERT INTO receipts(game,player,nonce)
                SELECT {id}, player, nonce FROM jsonb_to_recordset({receipts}::jsonb) AS r(player bigint,nonce text)"
            )
            .insert()
            .await?;
        }
        let mut changed = BTreeSet::new();
        if updated {
            game.persist().await?;
            changed = before.changed(&game.world, &game.blueprint, 0);
            changed = game.world.recipients(changed, 0, 0);
            changed.retain(|uid| !responses.contains(uid));
        } else if advanced && !responses.is_empty() {
            // Only replays succeeded. No speculative clock advancement was committed.
            game.world = db::query!("SELECT world FROM games WHERE id={id}")
                .scalar::<crate::game::World>()
                .await?
                .ok_or_else(|| laravel::abort(404))?;
        }
        Ok(Batch {
            game,
            at,
            decisions,
            changed,
        })
    })
    .await
}
