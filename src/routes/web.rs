use crate::http::handlers::{
    admin, art, blueprints, controls, games, guide, play, presets, reports, session, story, welcome,
};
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
    route
        .post("/blueprints", blueprints::store)
        .middleware(Throttle::per_minute(20));
    route.get("/presets", presets::index);
    route.get("/presets/{id}", presets::show);
    route
        .post("/presets", presets::store)
        .middleware(Throttle::per_minute(15));
    route
        .post("/games/{id}/spectate", controls::spectate)
        .middleware(Throttle::per_minute(20));
    route.get("/games", games::index);
    route.post("/games", games::store).middleware(Throttle::per_minute(20));
    route
        .post("/games/{id}/admission", games::admission)
        .middleware(Throttle::per_minute(20));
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
    route.get("/admin", admin::index);
    route.post("/admin", admin::update).middleware(Throttle::per_minute(40));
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
