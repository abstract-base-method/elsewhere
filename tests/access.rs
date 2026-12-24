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
