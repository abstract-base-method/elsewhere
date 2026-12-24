use laravel::db::{self,Transaction};

pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    db::query!(tx, "ALTER TABLE users ADD role text NOT NULL DEFAULT 'player', ADD suspended boolean NOT NULL DEFAULT false, ADD generation bigint NOT NULL DEFAULT 0;
    CREATE TABLE invitations (
        id bigserial PRIMARY KEY,
        digest text UNIQUE NOT NULL,
        email text NOT NULL,
        role text NOT NULL,
        expires timestamptz NOT NULL DEFAULT now() + interval '48 hours'
    );
    CREATE TABLE audit (
        id bigserial PRIMARY KEY,
        actor bigint REFERENCES users,
        action text NOT NULL,
        subject text NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE FUNCTION keep_history() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Audit history is append only'; END;
    $$;
    CREATE TRIGGER protect_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON audit
        FOR EACH STATEMENT EXECUTE FUNCTION keep_history();").unprepared().await?;
    Ok(())
}
