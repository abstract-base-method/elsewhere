use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

#[derive(Clone, Section)]
pub struct Artwork {
    #[env("ART_QUOTA_BYTES", default = 10000000)]
    pub quota: i64,
}

#[derive(Clone, Section)]
pub struct Story {
    #[env("STORY_MANAGED", default = false)]
    pub managed: bool,
    #[env("STORY_ENDPOINTS", separator = ",")]
    pub endpoints: Vec<String>,
    #[env("STORY_DAILY_REQUESTS", default = 50)]
    pub daily_requests: i64,
}
