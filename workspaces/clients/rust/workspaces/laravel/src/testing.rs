use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests.
pub fn create() -> Application {
    configure().create()
}

pub fn configure() -> ApplicationBuilder {
    // The database is a file outside of the checkout. Every test borrows a copy of it.
    let database = std::env::temp_dir().join("puth-laravel-example.sqlite");

    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("APP_DEBUG", "true"),
            ("CACHE_STORE", "memory"),
            ("DB_CONNECTION", "sqlite"),
            ("SESSION_DRIVER", "database"),
        ])
        .with_env("DATABASE_URL", format!("sqlite://{}?mode=rwc", database.display()))
        .refresh_database()
}
