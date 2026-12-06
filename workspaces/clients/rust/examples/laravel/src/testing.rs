use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests.
pub fn create() -> Application {
    configure().create()
}

pub fn configure() -> ApplicationBuilder {
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("APP_DEBUG", "true"),
            ("CACHE_STORE", "memory"),
            ("DB_CONNECTION", "sqlite"),
            ("SESSION_DRIVER", "database"),
        ])
        // Every test builds a database of its own in memory. A file would be shared: Laravel lends its copies to one
        // test after another, and a test that takes a copy while the connection of the last one is still closing
        // fails to boot with "database is locked".
        .with_env("DATABASE_URL", "sqlite::memory:")
        .refresh_database()
}
