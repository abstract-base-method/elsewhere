use laravel::db::{self, Transaction};

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    db::query!(
        tx,
        "ALTER TABLE seats ADD muted_until timestamptz;
         CREATE TABLE reports (
            id bigserial PRIMARY KEY,
            game bigint NOT NULL REFERENCES games,
            reporter bigint NOT NULL REFERENCES users,
            target bigint REFERENCES users,
            detail text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            reviewed_by bigint REFERENCES users,
            decision text,
            reason text,
            reviewed_at timestamptz
         );
         CREATE INDEX open_reports ON reports (id) WHERE reviewed_by IS NULL;"
    )
    .unprepared()
    .await?;
    Ok(())
}
