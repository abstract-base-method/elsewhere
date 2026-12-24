use crate::models::User;
use laravel::{auth::Authenticated, broadcast::Channels, db, prelude::*};
pub fn routes(channels: &mut Channels) {
    channels.private("world.{game}.{player}.{generation}", world);
}
async fn world(
    Params((game, player, generation)): Params<(u64, u64, i64)>,
    user: Authenticated<User>,
) -> laravel::Result<bool> {
    if user.id != player || user.suspended || user.generation != generation {
        return Ok(false);
    }
    Ok(db::query!(
        "SELECT EXISTS(SELECT 1 FROM seats WHERE game={game} AND player={player} AND status IN ('player','dm'))"
    )
    .scalar::<bool>()
    .await?
    .unwrap_or(false))
}
