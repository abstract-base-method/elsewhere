use crate::{access, models::Role};
use laravel::console::{Console, command};

/// Issue a two-day, single-use administrator invitation from the trusted server console.
#[command("admin:invite")]
pub async fn admin_invite(email: String, console: &mut Console) -> laravel::Result<()> {
    let code = access::invite(None, &email.trim().to_lowercase(), Role::Admin).await?;
    console.line(code);
    Ok(())
}
