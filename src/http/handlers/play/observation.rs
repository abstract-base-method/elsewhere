//! Share deserialization across readers of the same committed PostgreSQL row.
//! Membership is checked per request and never cached.
use super::*;
use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex, Weak};
use tokio::sync::OnceCell;

#[derive(db::FromRow)]
struct Access {
    version: String,
    director: bool,
}

type Revision = (u64, String);
type Readers = HashMap<Revision, Weak<OnceCell<Option<Game>>>>;

fn readers(revision: Revision) -> Arc<OnceCell<Option<Game>>> {
    static ACTIVE: LazyLock<Mutex<Readers>> = LazyLock::new(Mutex::default);
    let mut active = ACTIVE.lock().unwrap();
    if let Some(cell) = active.get(&revision).and_then(Weak::upgrade) {
        return cell;
    }
    active.retain(|_, cell| cell.strong_count() > 0);
    let cell = Arc::new(OnceCell::new());
    active.insert(revision, Arc::downgrade(&cell));
    cell
}

pub(super) async fn view(id: u64, user: &User) -> laravel::Result<Json<Value>> {
    let uid = user.id;
    let generation = user.generation;
    for _ in 0..3 {
        let access = db::query!(
            "SELECT g.xmin::text AS version, (s.status='dm' OR s.powers IS NOT NULL) AS director
         FROM games g JOIN seats s ON s.game=g.id JOIN users u ON u.id=s.player
         WHERE g.id={id} AND u.id={uid} AND u.generation={generation}
         AND NOT u.suspended AND s.status IN ('dm','player')"
        )
        .select_one_as::<Access>()
        .await?
        .ok_or_else(|| laravel::abort(404))?;
        let version = &access.version;
        let cell = readers((id, version.clone()));
        let shared = cell
        .get_or_try_init(async || {
            db::query!("SELECT g.*, NULL::text AS seat, NULL::jsonb AS grants FROM games g WHERE id={id} AND g.xmin::text={version}")
                .select_one_as::<Game>()
                .await
        })
        .await?;
        if let Some(g) = shared {
            let mut view = frame(g, user, now())?;
            view.0["manager"] = json!(access.director || g.admin(user));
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
