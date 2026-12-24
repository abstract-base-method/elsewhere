use app::models::{Role, User};
use laravel::{model::create, testing::prelude::*};

#[laravel::test]
async fn private_game_checks_access_and_replays(app: Application) -> laravel::Result<()> {
    let owner = create!(User {
        name: "Wren",
        email: "w@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    let form = json!({"title":"Ruins","visibility":"Private","capacity":2,"blueprint":{
 "theme":0,"seed":1,"regions":[{"name":"Camp","tiles":tiles}],"settings":{"sight":5},"rules":[],
 "intro":"Welcome","guide":"North","objective":"Escape","enemy":"Bear","classes":["Ranger"]}});
    app.post("/games")
        .acting_as(&player)
        .json(form.clone())
        .await
        .assert_status(403);
    app.post("/games").acting_as(&owner).json(form).await.assert_ok();
    let game = laravel::db::query!("SELECT id FROM games")
        .scalar::<u64>()
        .await?
        .unwrap();
    let url = format!("/games/{game}");
    app.get(&url).acting_as(&player).await.assert_not_found();
    app.post(format!("{url}/join"))
        .acting_as(&player)
        .json(json!({}))
        .await
        .assert_not_found();
    app.post(format!("{url}/controls"))
        .acting_as(&owner)
        .json(json!({"change":{"kind":"Invite","email":player.email}}))
        .await
        .assert_ok();
    app.post(format!("{url}/join"))
        .acting_as(&player)
        .json(json!({}))
        .await
        .assert_ok();
    app.get(format!("{url}/controls"))
        .acting_as(&player)
        .await
        .assert_not_found();
    let cmd = format!("{url}/command");
    app.post(&cmd)
        .acting_as(&player)
        .json(json!({"nonce":"enter-the-forest","epoch":1,"action":{"character":"Violet","class":0}}))
        .await
        .assert_ok();
    for _ in 0..2 {
        app.post(&cmd)
            .acting_as(&player)
            .json(json!({"nonce":"move-once-only-001","epoch":1,"action":{"kind":"Move","to":99}}))
            .await
            .assert_ok();
    }
    assert_eq!(
        laravel::db::query!("SELECT count(*) FROM receipts")
            .scalar::<i64>()
            .await?,
        Some(2)
    );
    app.post(format!("{url}/controls"))
        .acting_as(&owner)
        .json(json!({"change":{"kind":"Seat","player":player.id,"status":"blocked"}}))
        .await
        .assert_ok();
    app.get(&url).acting_as(&player).await.assert_not_found();
    Ok(())
}
