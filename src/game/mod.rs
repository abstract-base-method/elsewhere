mod actions;
mod adventure;
pub use adventure::*;
mod build;
mod roster;
pub use build::*;
pub use roster::*;
mod audience;
mod chapters;
mod dice;
pub use dice::{DiceGroup, DiceRules};
mod discovery;
pub use discovery::Generation;
mod living;
mod map;
pub use chapters::*;
pub use living::{
    Activity, Benefit, CalendarEvent, Directive, Errand, Living, Loss, Order, Repeat, Resident, Routine, Task,
};
mod rules;
mod tactics;
mod timeline;
pub use actions::{Action, Channel};
pub use map::*;
pub use tactics::*;
pub use timeline::{Condition, Recipients};

pub use rules::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, VecDeque};

pub type Id = u64;

// Laravel converts empty inputs to null. Authored copy is optional on blank maps.
fn optional_text<'de, D: serde::Deserializer<'de>>(input: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(input)?.unwrap_or_default())
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Actor {
    #[serde(default)]
    pub stance: Stance,
    #[serde(default)]
    pub build: Build,
    pub name: String,
    pub class: String,
    #[serde(default)]
    pub journey: Journey,
    #[serde(default)]
    pub personal: living::Personal,
    pub region: usize,
    pub at: usize,
    pub hp: u16,
    pub supplies: u16,
    pub xp: u16,
    pub reputation: i16,
    pub infected: bool,
    pub party: Option<Id>,
    pub follow: Option<Id>,
    pub memory: BTreeMap<usize, Vec<Option<Tile>>>,
    pub journal: VecDeque<String>,
    pub ready: u64,
    pub last_seen: u64,
    pub resting: Option<u64>,
    pub infection_tick: u64,
    #[serde(default)]
    revision: u64,
}
impl Actor {
    fn note(&mut self, text: impl Into<String>) {
        self.revision = self.revision.wrapping_add(1);
        self.journal.push_front(text.into());
        self.journal.truncate(60);
    }
    // Persistence also contains timers and map memory. Keep the wire format explicit.
    fn sheet(&self) -> Value {
        json!({
            "build":self.build,"stance":self.stance, "name": self.name, "class": self.class, "at": self.at, "region": self.region,
            "journey": self.journey, "hp": self.hp, "supplies": self.supplies,
            "xp": self.xp, "reputation": self.reputation, "infected": self.infected,
            "party": self.party, "follow": self.follow, "resting": self.resting,
            "journal": self.journal
        })
    }
    fn heal(&mut self, amount: u16) {
        self.hp = (self.hp + amount).min(20)
    }
    fn earn(&mut self, amount: u16, settings: &Settings) {
        if settings.progression {
            self.xp = self.xp.saturating_add(amount)
        }
    }
    pub fn online(&self, now: u64) -> bool {
        self.last_seen + 35000 > now
    }
}
// Keep this list separate from Actor. A visible traveler never exposes a private sheet.
#[derive(Serialize)]
struct NearbyTraveler {
    primary: bool,
    id: Id,
    at: usize,
    name: String,
    party: Option<Id>,
    hp: u16,
    cover: bool,
}

#[derive(Serialize)]
pub struct Projection {
    chapter: Value,
    actor: Value,
    level: u16,
    cells: Vec<Option<Tile>>,
    tactics: Value,
    heights: Vec<u8>,
    sight: Vec<bool>,
    routes: Vec<String>,
    departures: Option<Vec<Value>>,
    visited: Vec<usize>,
    combat: Option<Value>,
    time: u64,
    life: Value,
    weather: String,
    quest: String,
    completed: bool,
    paused: bool,
    theme: u8,
    pvp: bool,
    global: bool,
    clock: u16,
    others: Vec<NearbyTraveler>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Fight {
    #[serde(default)]
    resident: Option<usize>,
    region: usize,
    at: usize,
    enemy_hp: u16,
    queue: VecDeque<Id>,
    deadline: u64,
}
#[derive(Clone, Serialize, Deserialize, laravel::db::Json)]
pub struct World {
    #[serde(default)]
    pub roster: Roster,
    pub regions: Vec<Region>,
    pub actors: BTreeMap<Id, Actor>,
    fights: Vec<Fight>,
    #[serde(default)]
    schedule: Vec<timeline::Scheduled>,
    pub paused: bool,
    pub time: u64,
    last_tick: u64,
    pub completed: bool,
    #[serde(default)]
    ecology: living::Ecology,
    #[serde(default)]
    pub resolutions: BTreeMap<usize, usize>,
}
impl World {
    pub fn new(bp: &Blueprint, now: u64) -> Self {
        let mut regions = bp.regions.clone();
        regions[0].discover(bp.seed);
        let mut world = Self {
            ecology: Default::default(),
            regions,
            roster: Roster::default(),
            actors: BTreeMap::new(),
            fights: vec![],
            schedule: vec![],
            paused: false,
            time: u64::from(bp.settings.living.start_hour) * 3600000,
            last_tick: now,
            completed: false,
            resolutions: BTreeMap::new(),
        };
        world.seed_population(bp);
        world
    }
    pub fn fight(&self, id: Id) -> Option<usize> {
        self.fights.iter().position(|f| f.queue.contains(&id))
    }
    pub fn enter(&mut self, id: Id, name: &str, class: usize, bp: &Blueprint, now: u64) -> Outcome {
        self.enter_with_profile(id, name, class, None, bp, now)
    }

    pub fn enter_with_profile(
        &mut self,
        id: Id,
        name: &str,
        class: usize,
        profile: Option<Profile>,
        bp: &Blueprint,
        now: u64,
    ) -> Outcome {
        if self.actors.contains_key(&id) {
            return Ok(());
        }
        let Hero { name, class, origin } =
            bp.roster
                .choose(name, class, profile, self.roster.assignments.get(&id).copied(), bp)?;
        let language = bp.classes.iter().position(|x| *x == class).unwrap_or(0);
        let mut actor = Actor {
            stance: Stance::default(),
            name,
            class,
            build: Build {
                origin,
                ..Build::default()
            },
            journey: Journey::default(),
            personal: living::Personal::native(&bp.settings.living, language),
            region: 0,
            at: START,
            hp: 20,
            supplies: 3,
            xp: 0,
            reputation: 0,
            infected: false,
            party: None,
            follow: None,
            memory: BTreeMap::new(),
            journal: VecDeque::new(),
            ready: 0,
            last_seen: now,
            resting: None,
            infection_tick: self.time,
            revision: 0,
        };
        actor.note(&bp.intro);
        self.actors.insert(id, actor);
        self.observe(id, bp);
        Ok(())
    }
    fn visible(&self, id: Id, bp: &Blueprint) -> Vec<bool> {
        let a = &self.actors[&id];
        let r = &self.regions[a.region];
        let mut cells = vec![false; SIZE];
        let t = &bp.settings.tactics;
        let penalty = usize::from(self.night(bp) && !t.darkvision) * usize::from(t.night_penalty)
            + usize::from(self.weather(bp) == "Fog") * usize::from(t.fog_penalty);
        let radius = usize::from(bp.settings.sight).saturating_sub(penalty).max(2);
        let mut observed = [false; SIZE];
        let mut project = |at: usize| {
            if observed[at] {
                return;
            }
            observed[at] = true;
            for (i, c) in cells.iter_mut().enumerate() {
                *c = *c || r.sees(at, i, radius)
            }
        };
        project(a.at);
        if bp.settings.shared_sight && a.party.is_some() {
            for b in self
                .actors
                .values()
                .filter(|b| b.region == a.region && a.party == b.party && b.online(self.last_tick))
            {
                project(b.at);
            }
        }
        cells
    }
    pub fn observe(&mut self, id: Id, bp: &Blueprint) {
        if !bp.settings.tactics.memory {
            // A visit can matter to a quest without granting terrain recall.
            let a = self.actors.get_mut(&id).unwrap();
            a.memory.entry(a.region).or_default();
            return;
        }
        let sight = self.visible(id, bp);
        let a = self.actors.get_mut(&id).unwrap();
        let memory = a.memory.entry(a.region).or_default();
        memory.resize(SIZE, None);
        for (i, seen) in sight.into_iter().enumerate() {
            if seen {
                memory[i] = Some(self.regions[a.region].tiles[i]);
            }
        }
    }

    pub fn view(&self, id: Id, bp: &Blueprint, now: u64) -> Outcome<Value> {
        serde_json::to_value(self.projection(id, bp, now)?).map_err(|_| "Could not serialize the player's view.")
    }

    pub fn projection(&self, id: Id, bp: &Blueprint, now: u64) -> Outcome<Projection> {
        let a = self.actors.get(&id).ok_or("Create a character first.")?;
        let sight = self.visible(id, bp);
        let map = &self.regions[a.region];
        let cells: Vec<_> = sight
            .iter()
            .enumerate()
            .map(|(i, seen)| {
                if *seen {
                    Some(map.tiles[i])
                } else {
                    a.memory
                        .get(&a.region)
                        .and_then(|m| m.get(i).copied().flatten())
                        .filter(|_| bp.settings.tactics.memory)
                }
            })
            .collect();
        let others = self
            .actors
            .iter()
            .filter(|(uid, b)| {
                **uid != id
                    && a.region == b.region
                    && sight[b.at]
                    && self.discern(id, **uid, now)
                    && self.present(**uid, now, bp)
            })
            .map(|(&uid, b)| NearbyTraveler {
                primary: self.owner_of(uid) == uid,
                id: uid,
                at: b.at,
                name: b.name.clone(),
                party: b.party,
                hp: b.hp,
                cover: b.stance.delegate == Some(id)
                    && !b.online(now)
                    && self
                        .fight(uid)
                        .is_some_and(|n| self.fights[n].queue.front() == Some(&uid)),
            })
            .collect();
        let combat = self.fight(id).map(|n| {
            let f = &self.fights[n];
            let enemy = bp.settings.adventure.adversary(f.region, f.at);
            json!({
                "at": f.at, "hp": f.enemy_hp, "turn": f.queue.front() == Some(&id),
                "remaining": f.deadline.saturating_sub(now), "enemy": f.resident.map_or(enemy.map_or(&bp.enemy,|e|&e.name),|i|&bp.settings.living.residents[i].name),
                "attack":enemy.map(|e|&e.attack), "abilities":bp.settings.adventure.available(a,bp)
            })
        });
        let heights = sight
            .iter()
            .enumerate()
            .map(|(i, seen)| if *seen { map.height(i) } else { 0 })
            .collect();
        let life = self.life_view(id, a, bp, &sight);
        Ok(Projection {
            chapter: self.choices(id, bp),
            actor: a.sheet(),
            level: a.level_with(bp),
            cells,
            tactics: bp.settings.tactics.player_controls(),
            heights,
            sight,
            routes: self.regions.iter().map(|r| r.name.clone()).collect(),
            departures: bp.settings.adventure.departures(a),
            visited: a.memory.keys().copied().collect(),
            combat,
            time: self.time,
            life,
            weather: self.weather(bp).to_owned(),
            quest: bp.objective.clone(),
            completed: self.completed,
            paused: self.paused,
            theme: bp.theme,
            pvp: bp.settings.pvp,
            global: bp.settings.allow_global,
            clock: bp.settings.clock_rate,
            others,
        })
    }

    pub fn tell(&mut self, text: &str) {
        for (id, a) in &mut self.actors {
            if self.roster.blocked.contains(id) {
                continue;
            }
            a.note(text)
        }
    }
    fn knockouts(&mut self, bp: &Blueprint) {
        for (id, a) in self.actors.iter_mut().filter(|(_, a)| a.hp == 0) {
            for f in &mut self.fights {
                f.queue.retain(|uid| uid != id)
            }
            a.follow = None;
            a.resting = None;
            a.interrupt_work(&bp.settings.living, true);
            a.fall(bp);
        }
        self.fights.retain(|f| !f.queue.is_empty());
    }
    pub fn tick_for_command(&mut self, bp: &Blueprint, now: u64) {
        self.advance(bp, now, true)
    }
    pub fn tick(&mut self, bp: &Blueprint, now: u64) {
        self.advance(bp, now, false)
    }
    fn advance(&mut self, bp: &Blueprint, now: u64, resuming: bool) {
        let s = &bp.settings;
        let elapsed = now.saturating_sub(self.last_tick);
        self.last_tick = now;
        if self.paused {
            for f in &mut self.fights {
                f.deadline = f.deadline.saturating_add(elapsed);
            }
            return;
        }
        let active = self.actors.values().any(|a| a.online(now));
        let world_elapsed = if !active && matches!(s.persistence, Persistence::Session) {
            0
        } else {
            elapsed.saturating_mul(s.clock_rate as u64)
        };
        self.time = self.time.saturating_add(world_elapsed);
        self.advance_society(bp);
        let live = active || matches!(s.persistence, Persistence::Continuous);
        self.run_schedule(bp, world_elapsed, live);
        if !live {
            for a in self.actors.values_mut().filter(|a| a.infected) {
                a.infection_tick = self.time;
            }
            for f in &mut self.fights {
                f.deadline = f.deadline.saturating_add(elapsed);
            }
            // Settle held deadlines at the old position before a returning
            // player can move. The caller rolls back rejected commands.
            if resuming {
                self.run_schedule(bp, 0, true);
                self.knockouts(bp);
            }
            return;
        }
        self.expire_turns(s, now);
        self.knockouts(bp);
    }
}
impl World {
    pub fn resume_at(&mut self, now: u64) {
        for f in &mut self.fights {
            f.deadline = now + f.deadline.saturating_sub(self.last_tick);
        }
        self.last_tick = now
    }
    pub fn place(&mut self, region: usize, at: usize, tile: Tile) -> Outcome {
        if at == START
            || self.fights.iter().any(|f| f.region == region && f.at == at)
            || self.actors.values().any(|a| a.region == region && a.at == at)
        {
            return Err("Tile occupied or protected.");
        }
        let cell = self
            .regions
            .get_mut(region)
            .and_then(|r| r.tiles.get_mut(at))
            .ok_or("Outside the map.")?;
        *cell = tile;
        let map = &mut self.regions[region];
        if map.generation != Generation::Authored && !map.locked.contains(&at) {
            map.locked.push(at);
        }
        Ok(())
    }
}
