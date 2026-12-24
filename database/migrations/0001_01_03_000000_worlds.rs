use laravel::db::{self,Transaction};
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 db::query!(tx,"CREATE TABLE games(
 id bigserial PRIMARY KEY, owner bigint NOT NULL REFERENCES users, title text NOT NULL,
 visibility text NOT NULL, capacity integer NOT NULL, passcode text, question text,
 blueprint jsonb NOT NULL, world jsonb NOT NULL, epoch bigint NOT NULL DEFAULT 1,
 link text UNIQUE NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE TABLE seats(
 game bigint NOT NULL REFERENCES games, player bigint NOT NULL REFERENCES users,
 status text NOT NULL, answer text NOT NULL DEFAULT '', PRIMARY KEY(game,player)
 );
 CREATE INDEX player_index ON seats(player,game);
 CREATE TABLE saves(
 id bigserial PRIMARY KEY,game bigint NOT NULL REFERENCES games,
 world jsonb NOT NULL,blueprint jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE TABLE receipts(
 game bigint NOT NULL REFERENCES games,player bigint NOT NULL REFERENCES users,
 nonce text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(game,player,nonce)
 );").unprepared().await?;
 Ok(())
}
