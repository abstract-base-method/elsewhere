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
