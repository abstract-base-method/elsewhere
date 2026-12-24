mod handle_inertia_requests;

use laravel::http::{Next, middleware};
use laravel::prelude::*;

pub use handle_inertia_requests::HandleInertiaRequests;

#[middleware]
pub async fn current_session(request: Request, next: Next) -> laravel::Result<Response> {
    if let Some(user) = request.user::<crate::models::User>().await?
        && (user.suspended || request.session()?.get::<i64>("generation").unwrap_or(0) != user.generation)
    {
        request.session()?.invalidate()?;
        return Err(laravel::abort(403));
    }
    Ok(next.run(request).await.with_headers([
        ("cache-control", "private, no-store"),
        ("referrer-policy", "no-referrer"),
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
    ]))
}
