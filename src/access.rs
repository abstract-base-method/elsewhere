use crate::models::Role;
use laravel::db;
use sha2::{Digest, Sha256};

pub fn digest(token: &str) -> String {
    use std::fmt::Write;
    Sha256::digest(token)
        .iter()
        .fold(String::with_capacity(64), |mut text, b| {
            write!(text, "{b:02x}").unwrap();
            text
        })
}

pub async fn record(actor: Option<u64>, action: &str, subject: impl ToString) -> laravel::Result<()> {
    let subject = subject.to_string();
    db::query!("INSERT INTO audit(actor,action,subject) VALUES ({actor},{action},{subject})")
        .insert()
        .await?;
    Ok(())
}

pub async fn invite(actor: Option<u64>, email: &str, role: Role) -> laravel::Result<String> {
    let token = laravel::str::random(48);
    let hash = digest(&token);
    db::transaction(async |_| {
        let id = db::query!(
            "INSERT INTO invitations (digest,email,role,issuer) VALUES ({hash},{email},{role},{actor}) RETURNING id"
        )
        .insert_returning_id()
        .await?
        .unwrap();
        record(actor, "invite", id).await
    })
    .await?;
    Ok(token)
}
