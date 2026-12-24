use laravel::auth::{Authenticatable, RememberToken};
use laravel::hash::PasswordHash;
use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: String,
    #[default]
    pub role: Role,
    #[default]
    pub suspended: bool,
    #[default]
    pub generation: i64,
    #[default]
    #[serde(skip)]
    pub overrides: Overrides,
    pub email_verified_at: Option<Timestamp>,
    #[serde(skip)]
    pub password: PasswordHash,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        create!(User {
            name: fake.name(),
            email: fake.unique().email(),
            email_verified_at: laravel::now(),
            password: "password",
        })
    }

    pub fn unverified(self) -> Self {
        self.state(|user, _| user.email_verified_at(None::<Timestamp>))
    }
}

use laravel::prelude::Enum;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Admin,
    Moderator,
    Creator,
    Player,
}

impl User {
    pub fn require_admin(&self) -> laravel::Result<()> {
        if self.role != Role::Admin || self.suspended {
            return Err(laravel::abort(403));
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, laravel::db::Json)]
#[serde(default, deny_unknown_fields)]
pub struct Overrides {
    pub administer: Option<bool>,
    pub moderate: Option<bool>,
    pub create: Option<bool>,
    pub invite: Option<bool>,
    pub publish: Option<bool>,
    pub share_art: Option<bool>,
    pub ai: Option<bool>,
    pub worlds: Option<u32>,
    pub players: Option<u32>,
    pub invitations: Option<u32>,
    pub presets: Option<u32>,
    pub daily_requests: Option<u32>,
    pub storage_bytes: Option<u32>,
}

#[derive(Serialize)]
pub struct Permissions {
    pub administer: bool,
    pub moderate: bool,
    pub create: bool,
    pub invite: bool,
    pub publish: bool,
    pub share_art: bool,
    pub ai: bool,
}

impl User {
    pub fn permissions(&self) -> Permissions {
        let admin = self.role == Role::Admin;
        let p = self.overrides;
        Permissions {
            administer: admin || p.administer.unwrap_or(false),
            moderate: admin || p.moderate.unwrap_or(self.role == Role::Moderator),
            create: admin || p.create.unwrap_or(self.role == Role::Creator),
            invite: admin || p.invite.unwrap_or(false),
            publish: admin || p.publish.unwrap_or(false),
            share_art: admin || p.share_art.unwrap_or(false),
            ai: admin || p.ai.unwrap_or(true),
        }
    }

    // Serialize allocation against other requests and reject stale sessions waiting on the lock.
    pub async fn lock_resources(&self) -> laravel::Result<()> {
        use laravel::db;
        let uid = self.id;
        let generation = self.generation;
        db::query!("SELECT id FROM users WHERE id={uid} AND generation={generation} AND NOT suspended FOR UPDATE")
            .select_one()
            .await?
            .ok_or_else(|| laravel::abort(403))?;
        Ok(())
    }
}
