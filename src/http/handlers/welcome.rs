use crate::models::User;
use laravel::{
    auth::Authenticated,
    inertia::{self, Page, props},
};

#[laravel::auth::page(login)]
pub async fn show(user: Option<Authenticated<User>>) -> Page {
    inertia::render("Welcome", props! {signedIn=>user.is_some()})
}
