use laravel::db::{self, Transaction};

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    db::query!(
        tx,
        "ALTER TABLE users ADD overrides jsonb NOT NULL DEFAULT jsonb_build_object();
         ALTER TABLE seats ADD powers jsonb;
         ALTER TABLE invitations ADD issuer bigint REFERENCES users;
         CREATE INDEX active_invites_by_issuer ON invitations(issuer, expires);
         CREATE INDEX world_count_by_owner ON games(owner);
         CREATE INDEX art_storage_by_author ON artwork(author);
         ALTER TABLE games ADD allowlist boolean NOT NULL DEFAULT false;
         CREATE TABLE published_presets (
            id bigserial PRIMARY KEY,
            source bigint NOT NULL REFERENCES games,
            author bigint NOT NULL REFERENCES users,
            title text NOT NULL,
            blueprint jsonb NOT NULL,
            published_at timestamptz NOT NULL DEFAULT now(),
            withdrawn_at timestamptz
         );
         CREATE UNIQUE INDEX published_game ON published_presets(source) WHERE withdrawn_at IS NULL;
         CREATE INDEX preset_author ON published_presets(author) WHERE withdrawn_at IS NULL;"
    )
    .unprepared()
    .await?;
    Ok(())
}
