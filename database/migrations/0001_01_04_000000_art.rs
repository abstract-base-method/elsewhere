use laravel::db::{self,Transaction};
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 db::query!(tx,"CREATE TABLE artwork (
 id bigserial PRIMARY KEY, game bigint REFERENCES games, author bigint NOT NULL REFERENCES users,
 slot text NOT NULL, tag text NOT NULL, pixels text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE INDEX art_versions ON artwork(game,slot,id DESC);").unprepared().await?;
 Ok(())
}
