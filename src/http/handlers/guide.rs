use crate::models::{Role, User};
use laravel::{
    auth::Authenticated,
    db,
    inertia::{self, Page, props},
};
use serde::Serialize;

#[derive(Serialize)]
struct Chapter {
    slug: &'static str,
    text: &'static str,
}

macro_rules! chapter {
    ($slug:literal) => {
        Chapter {
            slug: $slug,
            text: include_str!(concat!("../../../docs/guide/", $slug, ".md")),
        }
    };
}

// Keep the table of contents and search corpus under the same authorization boundary.
pub async fn show(user: Authenticated<User>) -> laravel::Result<Page> {
    let viewer = user.id;
    let mut chapters = vec![
        chapter!("arrival"),
        chapter!("exploration"),
        chapter!("party"),
        chapter!("encounters"),
        chapter!("narration"),
    ];
    if user.permissions().create {
        chapters.push(chapter!("building"));
    }
    if user.role == Role::Admin
        || db::query!("SELECT EXISTS(SELECT 1 FROM seats WHERE player={viewer} AND (status='dm' OR (status='player' AND powers IS NOT NULL)))")
            .scalar::<bool>()
            .await?
            .unwrap_or(false)
    {
        chapters.push(chapter!("direction"));
    }
    if user.permissions().moderate {
        chapters.push(chapter!("moderation"));
    }
    if user.role == Role::Admin {
        chapters.push(chapter!("administration"));
    }

    Ok(inertia::render(
        "Guide",
        props! {
            name => &user.name,
            viewer => viewer,
            role => user.role,
            permissions => user.permissions(),
            chapters => chapters,
        },
    ))
}
