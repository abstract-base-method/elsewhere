use rand::Rng;
use serde::{Deserialize, Serialize};

pub type Outcome<T = ()> = Result<T, &'static str>;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub enum Tile {
    Floor,
    Wall,
    Water,
    Grove,
    Camp,
    Gate,
    Guard,
    Cache,
    Guide,
    Beacon,
    Ruin,
    Exit,
}
impl Tile {
    pub fn solid(self) -> bool {
        matches!(self, Self::Wall | Self::Water | Self::Gate | Self::Guard | Self::Guide)
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub enum Trigger {
    Discover,
    Open,
    Defeat,
    Speak,
    Rest,
    Wound,
    Finish,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum Effect {
    Heal,
    Harm,
    Supply,
    Experience,
    Infect,
    Cure,
    Renown,
    Broadcast,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Rule {
    pub when: Trigger,
    #[serde(default)]
    pub condition: super::Condition,
    #[serde(default)]
    pub delay_minutes: u16,
    #[serde(default)]
    pub recipients: super::Recipients,
    pub chance: u8,
    pub min_level: u8,
    #[serde(alias = "then")]
    pub effect: Effect,
    pub amount: u8,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub text: String,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub enum Check {
    D20,
    Advantage,
    Disadvantage,
    Percentile,
    Pool,
    Exploding,
    Opposed,
    Combined,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub enum Persistence {
    Session,
    Continuous,
    Hybrid,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub enum Death {
    Revive,
    Permanent,
    Respawn,
    Transform,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub tactics: super::Tactics,
    pub adventure: super::Adventure,
    pub check: Check,
    pub dice: super::DiceRules,
    pub difficulty: u8,
    pub sight: u8,
    pub hearing: u8,
    pub shared_sight: bool,
    pub pvp: bool,
    pub persistence: Persistence,
    pub death: Death,
    pub clock_rate: u16,
    pub progression: bool,
    pub customize: bool,
    pub safe_seconds: u16,
    pub turn_seconds: u16,
    pub rest_seconds: u16,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub weather: String,
    pub allow_global: bool,
    pub living: super::Living,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            adventure: Default::default(),
            tactics: Default::default(),
            check: Check::D20,
            dice: Default::default(),
            difficulty: 10,
            sight: 6,
            hearing: 5,
            shared_sight: false,
            pvp: false,
            persistence: Persistence::Hybrid,
            death: Death::Respawn,
            clock_rate: 20,
            progression: true,
            customize: true,
            safe_seconds: 30,
            turn_seconds: 30,
            rest_seconds: 15,
            weather: "Clear".into(),
            allow_global: true,
            living: Default::default(),
        }
    }
}
pub fn roll(count: u8, faces: u16) -> Outcome<Vec<u16>> {
    if !(1..=20).contains(&count) || !(2..=1000).contains(&faces) {
        return Err("Choose 1–20 dice with 2–1000 faces.");
    }
    Ok((0..count).map(|_| rand::rng().random_range(1..=faces)).collect())
}
