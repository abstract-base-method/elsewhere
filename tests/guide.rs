use app::models::{Role, User};
use laravel::{model::create, testing::prelude::*};

#[laravel::test]
async fn guide_limits_the_entire_search_corpus(app: Application) -> laravel::Result<()> {
    app.get("/guide").await.assert_redirect();
    let player = User::factory().create().await?;
    app.get("/guide")
        .acting_as(&player)
        .await
        .assert_ok()
        .assert_header_contains("cache-control", "no-store")
        .assert_header_contains("referrer-policy", "no-referrer")
        .assert_see("Your first expedition")
        .assert_dont_see("Building a world")
        .assert_dont_see("Directing a session")
        .assert_dont_see("Reviewing reports")
        .assert_dont_see("Server stewardship");

    let admin = create!(User {
        name: "Ash",
        email: "ash@example.org",
        password: "test password",
        role: Role::Admin
    })
    .await?;
    app.get("/guide")
        .acting_as(&admin)
        .await
        .assert_ok()
        .assert_see("Reviewing reports")
        .assert_see("Server stewardship")
        .assert_see("Directing a session")
        .assert_see("Building a world");
    Ok(())
}
