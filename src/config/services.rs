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
