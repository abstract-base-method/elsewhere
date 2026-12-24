mod activities;
mod calendar;
mod communication;
mod residents;
use super::*;
pub use activities::{Activity, Task};
pub use calendar::{Benefit, CalendarEvent, Repeat};
pub use residents::{Directive, Resident, Routine};

const MINUTE: u64 = 60_000;
const HOUR: u64 = 60 * MINUTE;
const DAY: u64 = 24 * HOUR;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Living {
    pub calendar: Vec<CalendarEvent>,
    pub seasons: Vec<String>,
    pub season_days: u16,
    pub start_hour: u8,
    pub dawn: u8,
    pub dusk: u8,
    pub forecast: Vec<String>,
    pub residents: Vec<Resident>,
    pub priorities: Vec<usize>,
    pub rumors: bool,
    pub minimum_trust: i16,
    pub max_fear: u16,
    pub faction_weight: bool,
    pub allow_local: bool,
    pub allow_direct: bool,
    pub allow_party: bool,
    pub rumor_hours: u16,
    pub forgiveness_days: u16,
    pub disguise: bool,
    pub errands: Vec<Errand>,
    pub languages: Vec<String>,
    pub ooc: bool,
    pub letters: bool,
    pub radio: bool,
    pub telepathy: bool,
    pub letter_minutes: u16,
    pub whisper: u8,
    pub shout: u8,
    pub craft: Activity,
    pub research: Activity,
    pub training: Activity,
    pub travel: Activity,
    pub rest_cost: u8,
    pub rest_offline: bool,
    pub slots: u8,
    pub expedition_skip: bool,
}

impl Default for Living {
    fn default() -> Self {
        Self {
            calendar: vec![],
            seasons: vec!["Spring".into(), "Summer".into(), "Autumn".into(), "Winter".into()],
            season_days: 30,
            start_hour: 8,
            dawn: 6,
            dusk: 20,
            forecast: vec![],
            residents: vec![],
            priorities: vec![],
            rumors: true,
            minimum_trust: 0,
            max_fear: 2,
            faction_weight: true,
            allow_local: true,
            allow_direct: true,
            allow_party: true,
            rumor_hours: 3,
            forgiveness_days: 7,
            disguise: false,
            errands: vec![],
            languages: vec![],
            ooc: false,
            letters: false,
            radio: false,
            telepathy: false,
            letter_minutes: 60,
            whisper: 1,
            shout: 0,
            craft: Activity {
                minutes: 10,
                cost: 0,
                offline: true,
                interrupt: true,
                enabled: true,
            },
            research: Activity {
                minutes: 15,
                cost: 1,
                offline: true,
                interrupt: true,
                enabled: true,
            },
            training: Activity {
                minutes: 0,
                cost: 1,
                offline: false,
                interrupt: true,
                enabled: true,
            },
            travel: Activity {
                minutes: 0,
                cost: 0,
                offline: false,
                interrupt: true,
                enabled: true,
            },
            rest_cost: 0,
            rest_offline: true,
            slots: 1,
            expedition_skip: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Errand {
    pub title: String,
    pub region: usize,
    pub shared: bool,
    pub first: Trigger,
    pub final_step: Trigger,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub ending: String,
    pub reward: u8,
    pub requires: Option<(usize, usize)>,
    pub loss: Option<Loss>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Loss {
    pub resident: usize,
    pub outcome: String,
    pub alternative: Option<Trigger>,
}

impl Living {
    pub(super) fn validate(&self, bp: &Blueprint) -> Outcome {
        if self.calendar.len() > 16 || self.calendar.iter().any(|e| !e.valid(bp)) {
            return Err("Check calendar times, regions, messages and amounts.");
        }
        if self.seasons.is_empty()
            || self.season_days == 0
            || self.season_days > 365
            || self.start_hour >= 24
            || self.dawn >= self.dusk
            || self.dusk >= 24
            || [&self.forecast, &self.seasons, &self.languages]
                .iter()
                .any(|items| items.len() > 12 || items.iter().any(|s| s.trim().is_empty() || s.len() > 40))
            || self.priorities.len() > 2
            || self.priorities.iter().any(|i| *i >= bp.regions.len())
            || self.residents.len() > 32
            || self.residents.iter().filter(|r| r.important).count() > 8
            || self.residents.iter().any(|r| !r.valid(bp))
            || self.errands.len() > 24
            || self.errands.iter().any(|e| {
                e.title.trim().is_empty()
                    || e.title.len() > 120
                    || e.ending.len() > 300
                    || e.region >= bp.regions.len()
                    || e.loss.as_ref().is_some_and(|loss| {
                        loss.resident >= self.residents.len()
                            || loss.outcome.trim().is_empty()
                            || loss.outcome.len() > 300
                    })
                    || e.requires
                        .is_some_and(|(area, index)| bp.chapters.get(area).and_then(|c| c.choices.get(index)).is_none())
            })
            || !(1..=3).contains(&self.slots)
            || self.whisper > 32
            || self.shout > 64
            || self.letter_minutes > 10080
            || self.rumor_hours > 168
            || self.forgiveness_days > 365
            || [&self.craft, &self.research, &self.travel, &self.training]
                .iter()
                .any(|task| task.minutes > 10080)
            || self.craft.minutes == 0
            || self.research.minutes == 0
        {
            return Err("Check the calendar, resident locations, task durations and quest references.");
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Personal {
    pub work: Vec<activities::Work>,
    consent: bool,
    progress: BTreeMap<usize, u8>,
    bonds: BTreeMap<usize, residents::Bond>,
    disguise_until: u64,
    language: usize,
    learned: Vec<usize>,
    frequency: u8,
    mail: Vec<communication::Letter>,
}

#[derive(Clone, Serialize, Deserialize, Default)]
pub struct Ecology {
    calendar_from: Option<u64>,
    #[serde(default)]
    pub(super) public_event: Option<String>,
    minds: Vec<residents::Mind>,
    news: VecDeque<residents::Rumor>,
    progress: BTreeMap<usize, u8>,
    forgiven: u64,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind")]
pub enum Order {
    Talk { resident: usize },
    Gift { resident: usize },
    Disguise,
    Tune { frequency: u8 },
    Language { index: usize },
    Begin { task: Task },
    Cancel { slot: usize },
    Vote,
}

impl World {
    pub fn weather<'a>(&self, bp: &'a Blueprint) -> &'a str {
        let forecast = &bp.settings.living.forecast;
        if forecast.is_empty() {
            return &bp.settings.weather;
        }
        &forecast[((self.time / DAY + u64::from(bp.seed)) % forecast.len() as u64) as usize]
    }

    pub(super) fn night(&self, bp: &Blueprint) -> bool {
        let l = &bp.settings.living;
        !(l.dawn..l.dusk).contains(&((self.time / HOUR % 24) as u8))
    }

    pub(super) fn life_view(&self, id: Id, a: &Actor, bp: &Blueprint, sight: &[bool]) -> Value {
        let l = &bp.settings.living;
        let days = self.time / DAY;
        let season = days / u64::from(l.season_days);
        let cycle = l.seasons.len() as u64;
        let errands: Vec<_> = l
            .errands
            .iter()
            .enumerate()
            .filter(|(_, e)| e.region == a.region && self.available(e))
            .map(|(i, e)| {
                let state = if e.shared {
                    &self.ecology.progress
                } else {
                    &a.personal.progress
                };
                let stage = state.get(&i).copied().unwrap_or(0);
                if stage < 2 && let Some(loss) = self.quest_loss(e) {
                    let status = if loss.alternative.is_some() { 1 } else { 3 };
                    return json!({"title":e.title,"shared":e.shared,"stage":status,
                                  "step":loss.alternative,"loss":loss.outcome});
                }
                json!({"title":e.title,"shared":e.shared,"stage":stage,"step":if stage==0 {e.first} else {e.final_step}})
            })
            .collect();
        let addresses: Vec<_> = if l.letters && a.party.is_some() {
            self.actors
                .iter()
                .filter(|(uid, b)| **uid != id && a.party == b.party)
                .map(|(uid, b)| json!({"id":uid,"name":b.name}))
                .collect()
        } else {
            vec![]
        };
        let work: Vec<_> = a
            .personal
            .work
            .iter()
            .map(|w| json!({"task":w.task,"minutes":w.end.saturating_sub(self.time).div_ceil(MINUTE)}))
            .collect();
        json!({
            "addresses":addresses, "season":l.seasons[(season%cycle) as usize], "day":days%u64::from(l.season_days)+1,
            "year":season/cycle+1,"night":self.night(bp),
            "residents":self.visible_residents(a,l,sight),
            "disguise":l.disguise, "masked":self.masked(a),
            "errands":errands, "work":work,"consent":a.personal.consent,
            "skip":l.expedition_skip, "craft":l.craft,"research":l.research,
            "training":l.training, "travel":l.travel,"rest_cost":l.rest_cost,
            "languages":l.languages, "learned":a.personal.learned, "language":a.personal.language,
            "allow_local":l.allow_local, "allow_direct":l.allow_direct,"allow_party":l.allow_party, "frequency":a.personal.frequency,"radio":l.radio, "telepathy":l.telepathy, "ooc":l.ooc, "letters":l.letters
        })
    }

    pub fn discovery_scene(&self, id: Id, bp: &Blueprint, at: usize) -> Outcome<Value> {
        let actor = self.actors.get(&id).ok_or("Enter the world first.")?;
        if at >= SIZE || !self.visible(id, bp)[at] {
            return Err("Choose a visible discovery.");
        }
        let region = &self.regions[actor.region];
        Ok(json!({"region":region.name,"tile":region.tiles[at],"weather":self.weather(bp),"night":self.night(bp)}))
    }

    pub fn public_scene(&self, bp: &Blueprint) -> Value {
        json!({"latest_world_notice":self.ecology.public_event,"weather":self.weather(bp),"night":self.night(bp),"complete":self.completed})
    }

    fn available(&self, e: &Errand) -> bool {
        e.requires
            .is_none_or(|(area, choice)| self.resolutions.get(&area) == Some(&choice))
    }

    pub(super) fn progress(&mut self, id: Id, bp: &Blueprint, when: Trigger, opponent: Option<usize>) {
        let l = &bp.settings.living;
        for (i, e) in l.errands.iter().enumerate() {
            if e.region != self.actors[&id].region || !self.available(e) {
                continue;
            }
            let loss = self.quest_loss(e);
            let a = self.actors.get_mut(&id).unwrap();
            let states = if e.shared {
                &mut self.ecology.progress
            } else {
                &mut a.personal.progress
            };
            let stage = states.get(&i).copied().unwrap_or(0);
            if let Some(loss) = loss {
                if stage < 2 && loss.alternative == Some(when) {
                    states.insert(i, 2);
                    a.earn(e.reward.into(), &bp.settings);
                    a.note(format!("{} · {}", e.title, loss.outcome));
                }
                continue;
            }
            if (stage == 0 && when == e.first) || (stage == 1 && when == e.final_step) {
                states.insert(i, stage + 1);
                if stage == 0 {
                    a.note(format!("{} · Next step · {:?}", e.title, e.final_step));
                } else {
                    a.earn(e.reward.into(), &bp.settings);
                    a.note(format!("{} · {}", e.title, e.ending));
                }
            }
        }
        if let Some(index) = opponent {
            let name = &l.residents[index].name;
            self.witness(id, bp, -2, false, &format!("defeated {name}"));
            return;
        }
        let impact = match when {
            Trigger::Finish => self
                .resolutions
                .get(&self.actors[&id].region)
                .and_then(|i| bp.chapters.get(self.actors[&id].region)?.choices.get(*i))
                .map_or(1, |c| c.faction_change),
            Trigger::Defeat | Trigger::Open => 1,
            _ => return,
        };
        self.witness(
            id,
            bp,
            impact,
            when == Trigger::Finish,
            match when {
                Trigger::Finish => "decided the region's fate",
                Trigger::Open => "opened a gate",
                _ => "defeated a guard",
            },
        );
    }

    pub(super) fn living_order(&mut self, id: Id, bp: &Blueprint, order: Order) -> Outcome {
        let l = &bp.settings.living;
        let a = self.actors.get_mut(&id).unwrap();
        match order {
            Order::Talk { resident } => self.converse(id, bp, resident, false)?,
            Order::Gift { resident } => self.converse(id, bp, resident, true)?,
            Order::Disguise => {
                if !l.disguise || a.supplies == 0 || a.personal.disguise_until > self.time {
                    return Err("A disguise requires a supply and permission.");
                }
                a.supplies -= 1;
                a.personal.disguise_until = self.time + HOUR;
                a.note("Masked for one world hour.");
            }
            Order::Tune { frequency } => {
                if !l.radio || frequency > 8 {
                    return Err("Invalid radio frequency.");
                }
                a.personal.frequency = frequency;
            }
            Order::Language { index } => {
                if !a.personal.learned.contains(&index) {
                    return Err("Study the language first.");
                }
                a.personal.language = index;
            }
            Order::Begin { task } => self.begin(id, task, bp)?,
            Order::Cancel { slot } => {
                if slot >= a.personal.work.len() {
                    return Err("No such activity.");
                }
                a.personal.work.remove(slot);
                a.personal.consent = false;
                a.note("Activity cancelled.");
            }
            Order::Vote => self.vote(id, bp)?,
        }
        Ok(())
    }
}

impl Personal {
    pub(super) fn native(l: &Living, class: usize) -> Self {
        let mut record = Self::default();
        if !l.languages.is_empty() {
            record.language = class % l.languages.len();
            record.learned.push(record.language);
        }
        record
    }
}
impl Actor {
    pub fn withdraw_consent(&mut self) {
        self.personal.consent = false;
    }
}
