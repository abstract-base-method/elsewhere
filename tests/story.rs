use app::models::User;
use laravel::{ai, db, testing::prelude::*};

#[laravel::test]
async fn storyteller_is_opt_in_per_user(app: Application) -> laravel::Result<()> {
    let fake = ai::fake()
        .reply::<ai::AnonymousAgent<String>>("A trail of footprints.")
        .prevent_stray_prompts();
    let user = User::factory().create().await?;
    let other = User::factory().create().await?;
    let key = laravel::str::random(40);
    let prompt = json!({"purpose":"Builder","prompt":"Describe a clue."});
    let settings = |url: &str| json!({"mode":"Personal","endpoint":url,"model":"test","key":key});
    app.post("/story")
        .acting_as(&user)
        .json(settings("https://unknown.invalid/v1"))
        .await
        .assert_status(422);
    app.post("/story")
        .acting_as(&user)
        .json(settings("https://provider.invalid/v1"))
        .await
        .assert_ok();
    let stored = db::query!("SELECT encrypted_key FROM ai_profiles")
        .scalar::<String>()
        .await?
        .unwrap();
    assert!(!stored.contains(&key));
    app.post("/story/prompt")
        .acting_as(&other)
        .json(prompt.clone())
        .await
        .assert_status(422);
    app.post("/story/prompt")
        .acting_as(&user)
        .json(prompt)
        .await
        .assert_ok()
        .assert_json(json!({"text":"A trail of footprints."}));
    fake.assert_prompted_times::<ai::AnonymousAgent<String>>(1);
    Ok(())
}

#[laravel::test]
async fn personal_scenes_and_shared_directions_use_distinct_profiles(app: Application) -> laravel::Result<()> {
    use app::models::Role;
    use laravel::model::create;
    let fake = ai::fake()
        .reply::<ai::AnonymousAgent<String>>(r#"{"duty":"Home","line":"Return at dusk."}"#)
        .reply::<ai::AnonymousAgent<String>>("The hour grows late.")
        .reply::<ai::AnonymousAgent<String>>("A worn stone path.")
        .reply::<ai::AnonymousAgent<String>>("Mist lifts from the square.")
        .reply::<ai::AnonymousAgent<String>>(r#"{"duty":"Delete","line":"Leave."}"#)
        .prevent_stray_prompts();
    let owner = create!(User {
        name: "Tess",
        email: "tess@example.org",
        password: "test password",
        role: Role::Creator
    })
    .await?;
    let player = User::factory().create().await?;
    let outsider = User::factory().create().await?;
    let profile = || json!({"mode":"Personal","endpoint":"https://provider.invalid/v1","model":"test","key":laravel::str::random(40)});
    app.post("/story").acting_as(&owner).json(profile()).await.assert_ok();
    let resident = |home| json!({"name":"Ada","faction":"Watch","routine":"Night","greeting":"Morning","home":home,"work":101,"important":false,"dialogue":true,"region":0,"sight":4});
    let mut tiles = vec!["Floor"; 192];
    tiles[98] = "Camp";
    let form = json!({"title":"Meeting","visibility":"Public","capacity":2,"blueprint":{
        "regions":[{"name":"Square","tiles":tiles}],"classes":["Scout"],"theme":0,"seed":0,"rules":[],
        "settings":{"clock_rate":1,"living":{"residents":[resident(99),resident(97)]}}
    }});
    app.post("/games").acting_as(&owner).json(form).await.assert_ok();
    let game = db::query!("SELECT id FROM games").scalar::<u64>().await?.unwrap();
    let url = format!("/games/{game}");
    app.post(format!("{url}/join"))
        .acting_as(&player)
        .json(json!({}))
        .await
        .assert_ok();
    let play = format!("{url}/command");
    app.post(&play)
        .acting_as(&player)
        .json(json!({"nonce":"enter-meeting-0001","epoch":1,"action":{"character":"Juno","class":0}}))
        .await
        .assert_ok();
    let ask =
        |purpose: &str, subject| json!({"purpose":purpose,"game":game,"subject":subject,"prompt":"What happens next?"});
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Enrich", 0))
        .await
        .assert_status(403);
    app.post("/story/prompt")
        .acting_as(&owner)
        .json(ask("Enrich", 0))
        .await
        .assert_ok()
        .assert_json(json!({"text":"Return at dusk.","duty":"Home"}));
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Discovery", 98))
        .await
        .assert_status(422);
    app.post("/story").acting_as(&player).json(profile()).await.assert_ok();
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Discovery", 0))
        .await
        .assert_status(422);
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Dialogue", 0))
        .await
        .assert_status(422);
    let talk = json!({"kind":"Living","order":{"kind":"Talk","resident":0}});
    app.post(&play)
        .acting_as(&player)
        .json(json!({"nonce":"talk-to-resident01","epoch":1,"action":talk}))
        .await
        .assert_ok()
        .assert_see("Morning")
        .assert_dont_see("Return at dusk.");
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Dialogue", 0))
        .await
        .assert_ok();
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Discovery", 98))
        .await
        .assert_ok();
    app.post(format!("{url}/controls"))
        .acting_as(&owner)
        .json(json!({"reason":"Close the market","change":{"kind":"Direct","resident":0,"duty":"Home","line":"Return at dusk.","faction":true}}))
        .await
        .assert_ok();
    app.post("/story/prompt")
        .acting_as(&player)
        .json(ask("Event", 0))
        .await
        .assert_status(429);
    app.post("/story/prompt")
        .acting_as(&outsider)
        .json(ask("Event", 0))
        .await
        .assert_status(403);
    app.post("/story/prompt")
        .acting_as(&owner)
        .json(ask("Event", 0))
        .await
        .assert_ok();
    app.get(&url)
        .acting_as(&player)
        .await
        .assert_ok()
        .assert_see("Mist lifts from the square.");
    app.post("/story/prompt")
        .acting_as(&owner)
        .json(ask("Enrich", 0))
        .await
        .assert_status(422);
    let uid = player.id;
    assert_eq!(
        db::query!("SELECT count(*) FROM ai_usage WHERE player={uid}")
            .scalar::<i64>()
            .await?,
        Some(2)
    );
    fake.assert_prompted_times::<ai::AnonymousAgent<String>>(5);
    fake.assert_prompted::<ai::AnonymousAgent<String>>(|prompt| {
        prompt.text().contains("Ada") && !prompt.text().contains("Morning")
    });
    Ok(())
}
