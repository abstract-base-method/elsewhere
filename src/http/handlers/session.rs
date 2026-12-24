use crate::{
    access,
    models::{Role, User},
};
use laravel::{
    auth::{Auth, Authenticated},
    db,
    hash::Password,
    inertia::{self, Inertia, Page, props},
    model::create,
    prelude::*,
    rate_limit::Limit,
};

#[laravel::input]
#[validate(anyone)]
pub struct Login {
    #[transform(lowercase)]
    #[validate(required, email)]
    email: String,
    #[validate(required)]
    password: Password,
}

pub async fn store(auth: Auth<User>, session: Session, Valid(form): Valid<Login>) -> laravel::Result<Json<bool>> {
    let user = auth
        .attempt(&form.email, &form.password)
        .throttle(Limit::per_minute(5))
        .await?;
    if user.suspended {
        auth.logout().await?;
        return Err(laravel::abort(403));
    }
    session.put("generation", user.generation);
    Ok(Json(true))
}

#[laravel::input]
#[validate(anyone)]
pub struct Redeem {
    #[transform(lowercase)]
    #[validate(required, email, unique(User::email))]
    email: String,
    #[validate(required, max_length(48))]
    name: String,
    #[validate(required, min_length(48), max_length(48))]
    code: String,
    #[validate(required, min_length(12), max_length(72))]
    password: Password,
}

pub async fn redeem(auth: Auth<User>, session: Session, Valid(form): Valid<Redeem>) -> laravel::Result<Json<bool>> {
    let hash = access::digest(&form.code);
    let email = &form.email;
    let user = db::transaction(async |_| {
        let role = db::query!(
            "DELETE FROM invitations WHERE digest={hash} AND email={email} AND expires>now() RETURNING role"
        )
        .scalar::<Role>()
        .await?
        .ok_or_else(|| laravel::abort_with(422, "This invitation is invalid or expired."))?;
        let user = create!(User {
            name: &form.name,
            email: &form.email,
            password: &form.password,
            role: role
        })
        .await?;
        access::record(Some(user.id), "redeem", user.id).await?;
        Ok(user)
    })
    .await?;
    auth.login(&user).await?;
    session.put("generation", user.generation);
    Ok(Json(true))
}

pub async fn destroy(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;
    inertia.clear_history();
    Ok(Redirect::to("/"))
}

#[laravel::auth::page(home)]
pub async fn home(user: Authenticated<User>) -> Page {
    inertia::render(
        "Atlas",
        props! {name=>&user.name,role=>user.role,permissions=>user.permissions(),viewer=>user.id},
    )
}
