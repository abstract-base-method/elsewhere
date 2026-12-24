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
    pub check: Check,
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
            tactics: Default::default(),
            check: Check::D20,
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
impl Settings {
    pub fn test(&self, bonus: u16) -> (bool, String) {
        let mut rng = rand::rng();
        let mut die = || rng.random_range(1u16..=20);
        let target = self.difficulty as u16;
        let (value, dc) = match self.check {
            Check::D20 => (die() + bonus, target),
            Check::Advantage => (die().max(die()) + bonus, target),
            Check::Disadvantage => (die().min(die()) + bonus, target),
            Check::Opposed => (die() + bonus, die()),
            Check::Percentile => (rng.random_range(1..=100) + bonus * 5, target * 5),
            Check::Pool => (
                (0..5 + bonus).filter(|_| rng.random_range(1..=6) >= 4).count() as u16,
                target.div_ceil(4),
            ),
            Check::Exploding => {
                let mut score = bonus;
                for _ in 0..20 {
                    let n = die();
                    score += n;
                    if n != 20 {
                        break;
                    }
                }
                (score, target)
            }
        };
        (value >= dc, format!("{:?} · {value} vs {dc}", self.check))
    }
}
