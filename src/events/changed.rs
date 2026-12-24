use laravel::{
    broadcast::{Broadcast, Channel},
    event::Event,
};
use serde_json::{Value, json};

#[derive(Event)]
#[event(broadcast)]
pub struct WorldChanged {
    pub(crate) destinations: Vec<String>,
}

impl Broadcast for WorldChanged {
    fn broadcast_on(&self) -> laravel::Result<Vec<Channel>> {
        self.destinations
            .iter()
            .map(|name| Channel::private(name.clone()))
            .collect()
    }

    fn broadcast_with(&self) -> laravel::Result<Value> {
        Ok(json!({}))
    }

    fn broadcast_as(&self) -> &str {
        "world.changed"
    }
}
