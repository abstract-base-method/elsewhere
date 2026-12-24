use app::{access, models::Role};
use laravel::testing::prelude::*;

#[laravel::test]
async fn invitations_are_email_bound_and_consumed_once(app: Application) -> laravel::Result<()> {
    let email = "a@example.org";
    let code = access::invite(None, email, Role::Player).await?;
    let signup =
        |address: &str| json!({"code":code,"email":address,"name":"Fern","password":"tested password for access"});
    app.post("/redeem")
        .json(signup("b@example.org"))
        .await
        .assert_status(422);
    app.post("/redeem").json(signup(email)).await.assert_ok();
    app.post("/redeem").json(signup(email)).await.assert_status(422);
    assert_eq!(
        laravel::db::query!("SELECT COUNT(*) FROM invitations")
            .scalar::<i64>()
            .await?,
        Some(0)
    );
    Ok(())
}

#[laravel::test]
async fn no_public_signup(app: Application) {
    app.post("/register").json(json!({})).await.assert_not_found();
    app.get("/atlas").await.assert_redirect();
}
#[laravel::test]
async fn the_audit_trail_rejects_rewrites(_app: Application) -> laravel::Result<()> {
    access::record(None, "test", "entry").await?;
    // A savepoint lets the test transaction continue after the expected PostgreSQL exception.
    let result = laravel::db::transaction(async |_| {
        laravel::db::query!("UPDATE audit SET subject='replaced'")
            .update()
            .await?;
        Ok(())
    })
    .await;
    assert!(result.is_err());
    assert_eq!(
        laravel::db::query!("SELECT subject FROM audit WHERE action='test'")
            .scalar::<String>()
            .await?
            .as_deref(),
        Some("entry")
    );
    Ok(())
}

#[laravel::test]
async fn players_cannot_read_administration(app: Application) -> laravel::Result<()> {
    let player = app::models::User::factory().create().await?;
    app.get("/admin").acting_as(&player).await.assert_status(403);
    app.post("/admin")
        .acting_as(&player)
        .json(json!({"change":{"kind":"Invite","email":"admin@example.org","role":"admin"}}))
        .await
        .assert_status(403);
    Ok(())
}
