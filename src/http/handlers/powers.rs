use super::games::Game;
use crate::models::User;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, laravel::db::Json)]
#[serde(default, deny_unknown_fields)]
pub(super) struct Powers {
    pub narrate: bool,
    pub build: bool,
    pub moderate: bool,
    pub intervene: bool,
    pub recover: bool,
    pub spectate: bool,
}

impl Game {
    pub(super) fn powers(&self, user: &User) -> Powers {
        if self.admin(user) {
            return Powers {
                narrate: true,
                build: true,
                moderate: true,
                intervene: true,
                recover: true,
                spectate: true,
            };
        }
        if !self.allows() {
            return Powers::default();
        }
        self.grants.unwrap_or_else(|| {
            let dm = self.seat.as_deref() == Some("dm");
            Powers {
                narrate: dm,
                build: dm,
                intervene: dm,
                ..Default::default()
            }
        })
    }
}
