use crate::http::handlers::art;
use crate::http::handlers::games;
use crate::http::handlers::guide;
use crate::http::handlers::reports;
use crate::http::handlers::story;
use crate::http::handlers::{controls, play};
use crate::http::handlers::{session, welcome};
use laravel::{http::middleware::Throttle, prelude::*};
pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route
        .post("/login", session::store)
        .middleware(Throttle::per_minute(20));
    route
        .post("/redeem", session::redeem)
        .middleware(Throttle::per_minute(10));
    route.post("/logout", session::destroy);
    route.get("/atlas", session::home);
    route.get("/guide", guide::show);
    route.get("/games", games::index);
    route.post("/games", games::store).middleware(Throttle::per_minute(20));
    route
        .post("/games/{id}/join", games::join)
        .middleware(Throttle::per_minute(20));
    route.get("/games/{id}", play::show);
    route
        .post("/games/{id}/command", play::command)
        .middleware(Throttle::per_second(14));
    route.get("/games/{id}/controls", controls::show);
    route
        .post("/games/{id}/controls", controls::update)
        .middleware(Throttle::per_minute(60));
    route.get("/reports", reports::index);
    route
        .post("/reports/{id}", reports::update)
        .middleware(Throttle::per_minute(30));
    route
        .post("/games/{id}/reports", reports::store)
        .middleware(Throttle::per_minute(5));
    route.get("/admin", controls::index);
    route
        .post("/admin", controls::admin)
        .middleware(Throttle::per_minute(40));
    route.get("/games/{id}/art", art::index);
    route
        .post("/games/{id}/art", art::store)
        .middleware(Throttle::per_minute(10));
    route.get("/story", story::show);
    route.post("/story", story::update).middleware(Throttle::per_minute(10));
    route
        .post("/story/prompt", story::generate)
        .middleware(Throttle::per_minute(6));
    route.fallback(async || laravel::abort(404));
}
