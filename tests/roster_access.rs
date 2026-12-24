use app::models::{Role, User};
use laravel::{model::create, testing::prelude::*};

#[laravel::test]
async fn assignment_and_shared_control_require_current_authority(app: Application) -> laravel::Result<()> {
    let host = create!(User {
        name: "Quill",
        email: "host@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let guest = User::factory().create().await?;
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    let blueprint = json!({"theme":0,"seed":1,"regions":[{"name":"Camp","tiles":tiles}],"settings":{},"rules":[],"classes":["Scout"],
        "roster":{"sharing":true,"presets":[{"name":"Clove","class":"Scout","origin":{}}]}});
    app.post("/games")
        .acting_as(&host)
        .json(json!({"title":"Wilds","visibility":"Public","capacity":2,"blueprint":blueprint}))
        .await
        .assert_ok();
    let game = laravel::db::query!("SELECT id FROM games")
        .scalar::<u64>()
        .await?
        .unwrap();
    let controls = format!("/games/{game}/controls");
    let cmd = format!("/games/{game}/command");
    app.post(format!("/games/{game}/join"))
        .acting_as(&guest)
        .json(json!({}))
        .await
        .assert_ok();
    let assign = json!({"reason":"Starter assignment","change":{"kind":"Assign","player":guest.id,"preset":0}});
    app.post(&controls)
        .acting_as(&guest)
        .json(assign.clone())
        .await
        .assert_not_found();
    app.post(&controls)
        .acting_as(&host)
        .json(assign.clone())
        .await
        .assert_ok();
    let entry = json!({"nonce":"enter-characters-01","epoch":1,"action":{"character":"Rose","class":0}});
    app.post(&cmd)
        .acting_as(&guest)
        .json(entry.clone())
        .await
        .assert_ok()
        .assert_dont_see("Rose");
    app.post(&cmd).acting_as(&host).json(entry).await.assert_ok();
    app.post(&controls)
        .acting_as(&host)
        .json(assign)
        .await
        .assert_status(422);
    let focus = json!({"nonce":"switch-to-host-01","epoch":1,"action":{"company":{"task":"Focus","actor":host.id}}});
    app.post(&cmd)
        .acting_as(&guest)
        .json(focus.clone())
        .await
        .assert_status(422);
    let share = |target: Option<u64>, nonce: &str| json!({"nonce":nonce,"epoch":1,"action":{"company":{"task":"Share","actor":host.id,"target":target}}});
    app.post(&cmd)
        .acting_as(&host)
        .json(share(Some(guest.id), "grant-to-guest-01"))
        .await
        .assert_ok();
    app.post(&cmd)
        .acting_as(&guest)
        .json(focus)
        .await
        .assert_ok()
        .assert_see("Rose");
    app.post(&cmd).acting_as(&guest).json(json!({"nonce":"cannot-spoof-voice","epoch":1,"actor":host.id,"action":{"kind":"Speak","channel":"Local","text":"From guest"}})).await.assert_status(403);
    app.post(&cmd)
        .acting_as(&host)
        .json(share(None, "revoke-from-guest"))
        .await
        .assert_ok();
    app.post(&cmd)
        .acting_as(&guest)
        .json(json!({"nonce":"stale-move-character","epoch":1,"actor":host.id,"action":{"kind":"Move","to":99}}))
        .await
        .assert_status(409);
    Ok(())
}
