use laravel::Application;
use laravel::foundation::ApplicationBuilder;
use laravel::{inertia, model};

use crate::middleware::HandleInertiaRequests;
use crate::models::User;
use crate::orders::{self, Shipping};
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_middleware(|middleware, _| {
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
        .with_services(|services| {
            services.instance(Shipping::new("Standard shipping"));
        })
        .with_events(|events, _| {
            events.listen(orders::record_order);
        })
        .with_routing(|routing, _| {
            routing.web(routes::web).api(routes::api);
        })
}

pub fn create() -> Application {
    configure().create()
}
