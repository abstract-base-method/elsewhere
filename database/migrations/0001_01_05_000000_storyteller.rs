use laravel::db::{self,Transaction};
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
 db::query!(tx,"CREATE TABLE ai_profiles (
 player bigint PRIMARY KEY REFERENCES users, provider text NOT NULL,
 endpoint text, model text, encrypted_key text
 );
 CREATE TABLE ai_usage (
 id bigserial PRIMARY KEY, player bigint NOT NULL REFERENCES users,
 requester bigint NOT NULL REFERENCES users, game bigint REFERENCES games,
 purpose text NOT NULL, provider text NOT NULL, tokens bigint NOT NULL DEFAULT 0,
 recorded_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE INDEX ai_by_player ON ai_usage(player,recorded_at);").unprepared().await?;
 Ok(())
}
