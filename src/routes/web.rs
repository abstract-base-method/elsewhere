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
    route.fallback(async || laravel::abort(404));
}
