//! Share deserialization across readers of the same committed PostgreSQL row.
//! Membership is checked per request and never cached.
use super::*;
use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::OnceCell;

#[derive(db::FromRow)]
struct Access {
    version: String,
    director: bool,
}

type Snapshot = Arc<OnceCell<Option<Game>>>;

struct Recent {
    version: String,
    opened: Instant,
    game: Snapshot,
}

fn readers(id: u64, version: &str) -> Snapshot {
    // A burst can span several waves of HTTP requests. Reuse only the
    // authorized row version, with no per-player state in the cache.
    static ACTIVE: LazyLock<Mutex<HashMap<u64, Recent>>> = LazyLock::new(Mutex::default);
    let mut active = ACTIVE.lock().unwrap();
    active.retain(|_, entry| entry.opened.elapsed() < Duration::from_millis(500));
    if let Some(entry) = active.get(&id).filter(|entry| entry.version == version) {
        return entry.game.clone();
    }
    if active.len() >= 8
        && !active.contains_key(&id)
        && let Some((&oldest, _)) = active.iter().min_by_key(|(_, entry)| entry.opened)
    {
        active.remove(&oldest);
    }
    let game = Arc::new(OnceCell::new());
    active.insert(
        id,
        Recent {
            version: version.to_owned(),
            opened: Instant::now(),
            game: game.clone(),
        },
    );
    game
}

pub(super) async fn view(id: u64, user: &User) -> laravel::Result<Json<Frame>> {
    let uid = user.id;
    let generation = user.generation;
    for _ in 0..3 {
        let access = db::query!(
            "SELECT g.xmin::text || '/' || g.ctid::text AS version, (s.status='dm' OR s.powers IS NOT NULL) AS director
             FROM games g JOIN seats s ON s.game=g.id JOIN users u ON u.id=s.player
             WHERE g.id={id} AND u.id={uid} AND u.generation={generation}
             AND NOT u.suspended AND s.status IN ('dm','player')"
        )
        .select_one_as::<Access>()
        .await?
        .ok_or_else(|| laravel::abort(404))?;
        let version = &access.version;
        let cell = readers(id, version);
        let shared = cell
            .get_or_try_init(async || {
                db::query!(
                    "SELECT g.*, NULL::text AS seat, NULL::jsonb AS grants FROM games g
                     WHERE id={id} AND (g.xmin::text || '/' || g.ctid::text)={version}"
                )
                .select_one_as::<Game>()
                .await
            })
            .await?;
        if let Some(g) = shared {
            let mut view = frame(g, user, now())?;
            view.0.manager = access.director || g.admin(user);
            return Ok(view);
        }
    }
    // If every shared read lost a race to a writer, fetch the seat, current
    // account generation and world together in one PostgreSQL snapshot.
    let game = Game::read(id, user).await?;
    if !game.allows() {
        return Err(laravel::abort(404));
    }
    frame(&game, user, now())
}
