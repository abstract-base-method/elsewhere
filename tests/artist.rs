use app::{
    http::handlers::story::GridDraft,
    models::{Role, User},
};
use laravel::{ai, db, model::create, testing::prelude::*};

type Artist = ai::AnonymousAgent<GridDraft>;

#[laravel::test]
async fn map_assistance_is_opt_in_and_creator_scoped(app: Application) -> laravel::Result<()> {
    let fake = ai::fake()
        .reply::<Artist>(GridDraft {
            rows: vec!["....+..........#".to_string(); 12],
        })
        .prevent_stray_prompts();
    let creator = create!(User {
        name: "Fern",
        email: "terrain@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    let payload = json!({"purpose":"MapDraft","prompt":"A forest crossing."});
    app.post("/story/prompt")
        .acting_as(&player)
        .json(payload.clone())
        .await
        .assert_status(403);
    app.post("/story/prompt")
        .acting_as(&creator)
        .json(payload.clone())
        .await
        .assert_status(422);
    app.post("/story")
        .acting_as(&creator)
        .json(connection())
        .await
        .assert_ok();
    app.post("/story/prompt")
        .acting_as(&creator)
        .json(payload)
        .await
        .assert_ok()
        .assert_see("Grove")
        .assert_dont_see("rows");
    fake.assert_prompted_times::<Artist>(1);
    assert_eq!(
        db::query!("SELECT count(*) FROM ai_usage").scalar::<i64>().await?,
        Some(1)
    );
    assert_eq!(db::query!("SELECT count(*) FROM games").scalar::<i64>().await?, Some(0));
    Ok(())
}

#[laravel::test]
async fn sprite_preview_requires_build_rights_and_never_publishes(app: Application) -> laravel::Result<()> {
    let fake = ai::fake()
        .reply::<Artist>(GridDraft {
            rows: vec![".KVCGWRT.KVCGWRT".to_string(); 16],
        })
        .prevent_stray_prompts();
    let creator = create!(User {
        name: "Reed",
        email: "palette@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    let blueprint = json!({"theme":0,"seed":1,"regions":[{"name":"Camp","tiles":tiles}],"settings":{},"rules":[],"classes":["Scout"]});
    app.post("/games")
        .acting_as(&creator)
        .json(json!({"title":"Palette","visibility":"Public","capacity":2,"blueprint":blueprint}))
        .await
        .assert_ok();
    let game = db::query!("SELECT id FROM games").scalar::<u64>().await?.unwrap();
    let payload = json!({"purpose":"SpriteDraft","game":game,"prompt":"A golden lantern."});
    app.post("/story/prompt")
        .acting_as(&player)
        .json(payload.clone())
        .await
        .assert_status(403);
    app.post("/story")
        .acting_as(&creator)
        .json(connection())
        .await
        .assert_ok();
    app.post("/story/prompt")
        .acting_as(&creator)
        .json(payload)
        .await
        .assert_ok()
        .assert_see("pixels")
        .assert_dont_see("rows");
    fake.assert_prompted_times::<Artist>(1);
    assert_eq!(
        db::query!("SELECT count(*) FROM artwork").scalar::<i64>().await?,
        Some(0)
    );
    Ok(())
}

fn connection() -> serde_json::Value {
    json!({"mode":"Personal","endpoint":"https://provider.invalid/v1","model":"test","key":laravel::str::random(40)})
}
