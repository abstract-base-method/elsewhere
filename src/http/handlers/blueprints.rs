use super::games::{decode, valid};
use crate::{
    game::Blueprint,
    models::{Role, User},
};
use laravel::{auth::Authenticated, prelude::*};
use serde_json::Value;

#[laravel::input]
#[validate(authenticated)]
pub struct Import {
    blueprint: Value,
}

// Return only the fields recognized by this engine, with missing defaults filled in.
pub async fn store(user: Authenticated<User>, Valid(form): Valid<Import>) -> laravel::Result<Json<Blueprint>> {
    if !matches!(user.role, Role::Creator | Role::Admin) {
        return Err(laravel::abort(403));
    }
    let draft: Blueprint = decode(form.blueprint)?;
    valid(draft.validate())?;
    Ok(Json(draft))
}
