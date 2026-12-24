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
    let mut imported = form["blueprint"].clone();
    imported["unexpected"] = json!("discarded-metadata");
    app.post("/blueprints")
        .acting_as(&player)
        .json(json!({"blueprint":imported}))
        .await
        .assert_status(403);
    app.post("/blueprints")
        .acting_as(&owner)
        .json(json!({"blueprint":imported}))
        .await
        .assert_ok()
        .assert_dont_see("discarded-metadata");
    imported["regions"][0]["tiles"][0] = json!("Unsupported");
    app.post("/blueprints")
        .acting_as(&owner)
        .json(json!({"blueprint":imported}))
        .await
        .assert_status(422);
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
        .json(json!({"reason":"Party invitation","change":{"kind":"Invite","email":player.email}}))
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
    app.get(&url)
        .acting_as(&player)
        .await
        .assert_ok()
        .assert_dont_see("last_seen")
        .assert_dont_see("infection_tick")
        .assert_dont_see("memory");
    let moderator = create!(User {
        name: "Pine",
        email: "pine@example.org",
        password: "test password",
        role: Role::Moderator
    })
    .await?;
    app.get("/reports").acting_as(&player).await.assert_status(403);
    app.post(&cmd)
        .acting_as(&owner)
        .json(json!({"nonce":"enter-owner-code","epoch":1,"action":{"character":"Robin","class":0}}))
        .await
        .assert_ok();
    // The same committed row can serve multiple readers. Each response has
    // its own identity, perspective and permissions.
    for (viewer, own, peer, manager) in [(&owner, "Robin", "Violet", true), (&player, "Violet", "Robin", false)] {
        app.get(&url)
            .acting_as(viewer)
            .await
            .assert_ok()
            .assert_json_path("focus", viewer.id)
            .assert_json_path("manager", manager)
            .assert_json_path("view.actor.name", own)
            .assert_json_path("view.others.0.name", peer)
            .assert_json_missing_path("view.others.0.journal");
    }
    // Revoking only the seat must deny access even if the world row is unchanged.
    let uid = player.id;
    laravel::db::query!("UPDATE seats SET status='blocked' WHERE game={game} AND player={uid}")
        .update()
        .await?;
    app.get(&url).acting_as(&player).await.assert_not_found();
    laravel::db::query!("UPDATE seats SET status='player' WHERE game={game} AND player={uid}")
        .update()
        .await?;
    let reports = format!("{url}/reports");
    app.post(&reports)
        .acting_as(&owner)
        .json(json!({"target":moderator.id,"detail":"Unseen traveler"}))
        .await
        .assert_not_found();
    app.post(&reports)
        .acting_as(&owner)
        .json(json!({"target":player.id,"detail":"Repeated messages"}))
        .await
        .assert_ok();
    app.get("/reports")
        .acting_as(&moderator)
        .await
        .assert_ok()
        .assert_see("Repeated messages")
        .assert_dont_see("Violet")
        .assert_dont_see("blueprint");
    app.get(&url).acting_as(&moderator).await.assert_not_found();
    let ticket = laravel::db::query!("SELECT id FROM reports")
        .scalar::<u64>()
        .await?
        .unwrap();
    let decision = json!({"decision":"Mute","reason":"Verified by a moderator"});
    app.post(format!("/reports/{ticket}"))
        .acting_as(&moderator)
        .json(decision.clone())
        .await
        .assert_ok();
    app.post(format!("/reports/{ticket}"))
        .acting_as(&moderator)
        .json(decision)
        .await
        .assert_not_found();
    app.post(&cmd)
        .acting_as(&player)
        .json(
            json!({"nonce":"message-attempt-01","epoch":1,"action":{"kind":"Speak","channel":"Local","text":"Hello"}}),
        )
        .await
        .assert_status(403);
    app.post(format!("{url}/controls"))
        .acting_as(&owner)
        .json(json!({"reason":"Block","change":{"kind":"Seat","player":player.id,"status":"blocked"}}))
        .await
        .assert_ok();
    app.get(&url).acting_as(&player).await.assert_not_found();
    Ok(())
}

#[laravel::test]
async fn blank_world_round_trips_through_import_and_publish(app: Application) -> laravel::Result<()> {
    let creator = create!(User {
        name: "Fern",
        email: "fern@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    let blueprint = json!({
        "theme":0,"seed":42,"regions":[{"name":"First region","tiles":tiles}],
        "intro":"","guide":"","objective":"","enemy":"Guardian","classes":["Explorer"],
        "settings":{},"chapters":[],"rules":[]
    });
    app.post("/blueprints")
        .acting_as(&creator)
        .json(json!({"blueprint":blueprint}))
        .await
        .assert_ok();
    app.post("/games")
        .acting_as(&creator)
        .json(json!({
            "blueprint":blueprint, "visibility":"Private","capacity":0,"title":"Blank"
        }))
        .await
        .assert_ok();
    Ok(())
}
