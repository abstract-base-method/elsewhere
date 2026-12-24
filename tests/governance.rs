use app::models::{Overrides, Role, User};
use laravel::{db, model::create, testing::prelude::*};

fn world() -> serde_json::Value {
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    json!({"title":"Ruins","visibility":"Public","capacity":2,"allowlist":true,"blueprint":{
        "theme":0,"seed":1,"regions":[{"name":"Camp","tiles":tiles}],"settings":{"sight":5},"rules":[],
        "intro":"Welcome","guide":"Secret stairs","objective":"Escape","enemy":"Bear","classes":["Ranger"]}})
}

#[laravel::test]
async fn account_limits_and_publication_are_enforced_on_the_server(app: Application) -> laravel::Result<()> {
    let rules = Overrides {
        create: Some(true),
        publish: Some(true),
        invite: Some(true),
        players: Some(2),
        worlds: Some(1),
        invitations: Some(0),
        ..Overrides::default()
    };
    let owner = create!(User {
        name: "Wren",
        email: "wren@example.org",
        password: "test password",
        role: Role::Player,
        overrides: rules
    })
    .await?;
    let player = User::factory().create().await?;
    let mut too_large = world();
    too_large["capacity"] = json!(0);
    app.post("/games")
        .acting_as(&owner)
        .json(too_large)
        .await
        .assert_status(422);
    app.post("/games").acting_as(&owner).json(world()).await.assert_ok();
    app.post("/games")
        .acting_as(&owner)
        .json(world())
        .await
        .assert_status(422);
    for (role, status) in [("admin", 403), ("player", 422)] {
        app.post("/admin")
            .acting_as(&owner)
            .json(json!({"change":{"kind":"Invite","email":"name@example.org","role":role}}))
            .await
            .assert_status(status);
    }
    let game = db::query!("SELECT id FROM games").scalar::<u64>().await?.unwrap();
    let publish = json!({"game":game,"reason":"Share the base map"});
    app.post("/presets")
        .acting_as(&player)
        .json(publish.clone())
        .await
        .assert_status(403);
    app.post("/presets").acting_as(&owner).json(publish).await.assert_ok();
    let id = db::query!("SELECT id FROM published_presets")
        .scalar::<u64>()
        .await?
        .unwrap();
    let url = format!("/presets/{id}");
    app.get(&url).acting_as(&player).await.assert_status(403);
    app.get(&url)
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_see("Secret stairs")
        .assert_dont_see("actors");
    let withdraw = json!({"withdraw":id,"reason":"Retire this edition"});
    app.post("/presets")
        .acting_as(&player)
        .json(withdraw.clone())
        .await
        .assert_not_found();
    app.post("/presets").acting_as(&owner).json(withdraw).await.assert_ok();
    app.get(&url).acting_as(&owner).await.assert_not_found();
    Ok(())
}

#[laravel::test]
async fn delegation_limits_both_commands_and_disclosure(app: Application) -> laravel::Result<()> {
    let owner = create!(User {
        name: "Summer",
        email: "summer@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    app.post("/games").acting_as(&owner).json(world()).await.assert_ok();
    let game = db::query!("SELECT id FROM games").scalar::<u64>().await?.unwrap();
    let controls = format!("/games/{game}/controls");
    let join = format!("/games/{game}/join");
    let watch = format!("/games/{game}/spectate");
    app.post(&join)
        .acting_as(&player)
        .json(json!({}))
        .await
        .assert_not_found();
    app.post(&controls)
        .acting_as(&owner)
        .json(json!({"reason":"Party invitation","change":{"kind":"Invite","email":player.email}}))
        .await
        .assert_ok();
    app.post(&join).acting_as(&player).json(json!({})).await.assert_ok();
    let delegate = |powers: serde_json::Value| {
        json!({
            "change":{"kind":"Delegate","player":player.id,"powers":powers},"reason":"Cover this session"
        })
    };
    app.post(&controls)
        .acting_as(&owner)
        .json(delegate(json!({"narrate":true})))
        .await
        .assert_ok();
    app.get(&controls)
        .acting_as(&player)
        .await
        .assert_ok()
        .assert_dont_see("Secret stairs");
    app.post(&controls)
        .acting_as(&player)
        .json(json!({"reason":"Morning","change":{"kind":"Tell","text":"Daybreak"}}))
        .await
        .assert_ok();
    for change in [
        json!({"kind":"Pause"}),
        json!({"kind":"Save"}),
        json!({"kind":"Seat","player":player.id,"status":"dm"}),
    ] {
        app.post(&controls)
            .acting_as(&player)
            .json(json!({"change":change}))
            .await
            .assert_status(403);
    }
    let reason = json!({"reason":"Check placement"});
    app.post(&watch)
        .acting_as(&player)
        .json(reason.clone())
        .await
        .assert_not_found();
    app.post(&controls)
        .acting_as(&owner)
        .json(delegate(json!({"spectate":true})))
        .await
        .assert_ok();
    app.post(&watch)
        .acting_as(&player)
        .json(reason)
        .await
        .assert_ok()
        .assert_dont_see("Secret stairs")
        .assert_dont_see("journal");
    app.post(&controls)
        .acting_as(&owner)
        .json(delegate(json!(null)))
        .await
        .assert_ok();
    app.get(&controls).acting_as(&player).await.assert_not_found();
    let uid = player.id;
    assert_eq!(
        db::query!("SELECT count(*) FROM audit WHERE actor={uid} AND action LIKE 'spectate%Check placement'")
            .scalar::<i64>()
            .await?,
        Some(1)
    );
    Ok(())
}

#[laravel::test]
async fn admin_changes_revoke_sessions_and_are_audited(app: Application) -> laravel::Result<()> {
    let admin = create!(User {
        name: "Sage",
        email: "sage@example.org",
        password: "test password",
        role: Role::Admin
    })
    .await?;
    let player = User::factory().create().await?;
    let target = player.id;
    let rules = json!({"change":{"kind":"Rules","player":target,"overrides":{"invite":true,"ai":false},"reason":"Host a limited trial"}});
    app.post("/admin")
        .acting_as(&player)
        .json(rules.clone())
        .await
        .assert_status(403);
    app.post("/admin").acting_as(&admin).json(rules).await.assert_ok();
    app.get("/admin")
        .acting_as(&admin)
        .await
        .assert_ok()
        .assert_see("Host a limited trial");
    assert_eq!(
        db::query!("SELECT generation FROM users WHERE id={target} AND (overrides->>'invite')::boolean")
            .scalar::<i64>()
            .await?,
        Some(1)
    );
    Ok(())
}

#[laravel::test]
async fn unlisted_worlds_require_the_link_and_a_complete_application(app: Application) -> laravel::Result<()> {
    let owner = create!(User {
        name: "Sage",
        email: "sage@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    let mut form = world();
    form["allowlist"] = json!(false);
    form["visibility"] = json!("Unlisted");
    form["question"] = json!("When are you free?\nWhat is your play style?");
    app.post("/games").acting_as(&owner).json(form).await.assert_ok();
    let game = db::query!("SELECT id FROM games").scalar::<u64>().await?.unwrap();
    let key = db::query!("SELECT link FROM games WHERE id={game}")
        .scalar::<String>()
        .await?
        .unwrap();
    let admission = format!("/games/{game}/admission");
    let join = format!("/games/{game}/join");
    app.post(&admission)
        .acting_as(&player)
        .json(json!({"link":"wrong"}))
        .await
        .assert_not_found();
    app.post(&admission)
        .acting_as(&player)
        .json(json!({"link":key}))
        .await
        .assert_ok()
        .assert_see("play style")
        .assert_dont_see("Secret stairs");
    app.post(&join)
        .acting_as(&player)
        .json(json!({"link":key,"answer":"Weekends"}))
        .await
        .assert_status(422);
    app.post(&join)
        .acting_as(&player)
        .json(json!({"link":key,"answer":"Weekends\nExploration"}))
        .await
        .assert_ok();
    app.get(format!("/games/{game}/controls"))
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_see("Exploration");
    Ok(())
}
