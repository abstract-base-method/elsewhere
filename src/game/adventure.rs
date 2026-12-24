//! Authored encounters and paired entrances use the same region and tile coordinates as play.
use super::*;
use std::collections::BTreeSet;

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub struct Adventure {
    pub adversaries: Vec<Adversary>,
    pub abilities: Vec<Ability>,
    pub passages: Vec<Passage>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Adversary {
    pub name: String,
    pub region: usize,
    pub at: Option<usize>,
    pub health: u16,
    pub attack: String,
    pub effect: Attack,
    pub damage: u16,
    pub experience: u16,
    pub supplies: u16,
    pub item: Option<usize>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub enum Attack {
    Strike,
    Poison,
    Plunder,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Ability {
    pub name: String,
    pub skill: Skill,
    pub effect: Technique,
    pub power: u16,
    pub cost: u16,
    pub level: u16,
    pub class: Option<usize>,
    pub talent: Option<usize>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub enum Technique {
    Assault,
    Drain,
    Riposte,
    Mend,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Entrance {
    pub region: usize,
    pub at: usize,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Passage {
    pub name: String,
    pub from: Entrance,
    pub to: Entrance,
}

impl Passage {
    fn other(&self, here: Entrance) -> Option<Entrance> {
        if here == self.from {
            Some(self.to)
        } else if here == self.to {
            Some(self.from)
        } else {
            None
        }
    }
}

fn valid_name(text: &str) -> bool {
    !text.trim().is_empty() && text.len() <= 64 && !text.chars().any(char::is_control)
}

impl Adventure {
    pub(super) fn validate(&self, bp: &Blueprint) -> Outcome {
        if self.adversaries.len() > 48 || self.abilities.len() > 24 || self.passages.len() > 32 {
            return Err("Use at most 48 enemies, 24 abilities and 32 passages.");
        }
        // Check the final generated map. An unlocked custom entrance may disappear on discovery.
        let mut maps = bp.regions.clone();
        for (i, region) in maps.iter_mut().enumerate() {
            region.discover(bp.seed.wrapping_add(i as u32));
        }
        let mut spawns = BTreeSet::new();
        for enemy in &self.adversaries {
            let Some(region) = maps.get(enemy.region) else {
                return Err("Unknown enemy region.");
            };
            if !valid_name(&enemy.name)
                || !valid_name(&enemy.attack)
                || !(1..=500).contains(&enemy.health)
                || !(1..=20).contains(&enemy.damage)
                || enemy.experience > 1000
                || enemy.supplies > 100
                || enemy.item.is_some_and(|i| i >= bp.roster.items.len())
                || enemy
                    .at
                    .is_some_and(|i| !matches!(region.tiles.get(i), Some(Tile::Guard | Tile::Gate)))
                || !spawns.insert((enemy.region, enemy.at))
            {
                return Err("Use unique enemy positions on a guard or gate and check rewards, health and damage.");
            }
        }
        for skill in &self.abilities {
            if !valid_name(&skill.name)
                || !(1..=40).contains(&skill.power)
                || skill.cost > 100
                || !(1..=bp.roster.level_cap).contains(&skill.level)
                || skill
                    .class
                    .is_some_and(|i| bp.roster.classless || i >= bp.classes.len())
                || skill.talent.is_some_and(|i| i >= bp.roster.talents.len())
            {
                return Err("Check ability names, costs, power and requirements.");
            }
        }
        let mut routes = BTreeSet::new();
        for passage in &self.passages {
            if !valid_name(&passage.name) || passage.from.region == passage.to.region {
                return Err("Name each passage and select two different regions.");
            }
            for (start, end) in [(passage.from, passage.to), (passage.to, passage.from)] {
                let tile = maps.get(start.region).and_then(|r| r.tiles.get(start.at));
                if !matches!(tile, Some(Tile::Exit | Tile::Camp))
                    || !routes.insert((start.region, start.at, end.region))
                {
                    return Err("Use camps or exits with a unique destination for each route.");
                }
            }
        }
        Ok(())
    }

    pub(super) fn adversary(&self, region: usize, at: usize) -> Option<&Adversary> {
        self.adversaries
            .iter()
            .filter(|e| e.region == region && e.at.is_none_or(|position| position == at))
            .max_by_key(|e| e.at.is_some())
    }

    pub fn entrance(&self, region: usize, at: usize) -> bool {
        let point = Entrance { region, at };
        self.passages.iter().any(|p| p.other(point).is_some())
    }

    // Only reveal links reachable at this tile. Never disclose distant coordinates.
    pub(super) fn departures(&self, actor: &Actor) -> Option<Vec<Value>> {
        (!self.passages.is_empty()).then(|| {
            self.passages
                .iter()
                .filter_map(|passage| {
                    let dest = passage.other(Entrance {
                        region: actor.region,
                        at: actor.at,
                    })?;
                    Some(json!({"name":passage.name,"region":dest.region}))
                })
                .collect()
        })
    }

    pub(super) fn available(&self, actor: &Actor, bp: &Blueprint) -> Vec<Value> {
        self.abilities
            .iter()
            .enumerate()
            .filter(|(_, ability)| ability.unlocked(actor, bp))
            .map(|(index, ability)| {
                json!({"index":index,"name":ability.name,"skill":ability.skill,
                "effect":ability.effect,"cost":ability.cost,"power":ability.power})
            })
            .collect()
    }
}

impl Blueprint {
    pub(super) fn arrival(&self, region: usize, at: usize, next: usize) -> Outcome<usize> {
        if next >= self.regions.len() {
            return Err("Unknown destination.");
        }
        let passages = &self.settings.adventure.passages;
        if passages.is_empty() {
            return Ok(START);
        }
        passages
            .iter()
            .filter_map(|link| link.other(Entrance { region, at }))
            .find(|dest| dest.region == next)
            .map(|dest| dest.at)
            .ok_or("Find a passage leading to that region.")
    }
}

impl Ability {
    fn unlocked(&self, actor: &Actor, bp: &Blueprint) -> bool {
        actor.level_with(bp) >= self.level
            && self.class.is_none_or(|i| bp.classes.get(i) == Some(&actor.class))
            && self.talent.is_none_or(|i| actor.build.talents.contains(&i))
    }
}

impl Actor {
    pub(super) fn ability(&mut self, index: usize, bp: &Blueprint) -> Outcome<(u16, u16)> {
        let ability = bp
            .settings
            .adventure
            .abilities
            .get(index)
            .filter(|a| a.unlocked(self, bp))
            .ok_or("Ability unavailable.")?;
        self.supplies = self.supplies.checked_sub(ability.cost).ok_or("Not enough supplies.")?;
        self.note(format!("Used {}.", ability.name));
        if !self.test_skill(ability.skill, 0, bp) {
            return Ok((0, 0));
        }
        let power = ability.power;
        Ok(match ability.effect {
            Technique::Assault => (power, 0),
            Technique::Riposte => (power.div_ceil(2), power),
            Technique::Drain => {
                self.heal(power.div_ceil(2));
                (power, 0)
            }
            Technique::Mend => {
                self.heal(power);
                (0, 0)
            }
        })
    }

    pub(super) fn retaliate(&mut self, enemy: Option<&Adversary>, shield: u16, time: u64) -> bool {
        let damage = enemy.map_or(3, |e| e.damage).saturating_sub(shield);
        if damage == 0 {
            self.note("You parried the counterattack.");
            return false;
        }
        self.hp = self.hp.saturating_sub(damage);
        if let Some(e) = enemy {
            self.note(format!("{} · {damage} damage.", e.attack));
            match e.effect {
                Attack::Strike => {}
                Attack::Poison => {
                    if !self.infected {
                        self.infection_tick = time;
                    }
                    self.infected = true;
                    self.note("You are infected.");
                }
                Attack::Plunder => {
                    self.supplies = self.supplies.saturating_sub(1);
                    self.note("A supply was stolen.");
                }
            }
        }
        true
    }

    pub(super) fn victory(&mut self, enemy: Option<&Adversary>, bp: &Blueprint) {
        self.earn(enemy.map_or(bp.roster.victory_xp, |e| e.experience), &bp.settings);
        if let Some(e) = enemy {
            self.supplies = self.supplies.saturating_add(e.supplies);
            if let Some(i) = e.item
                && let Some(item) = bp.roster.items.get(i)
                && self.build.items.len() < 24
            {
                self.build.items.push(i);
                self.note(format!("Recovered {}.", item.name));
            }
            self.note(format!("Victory over {} · {} supplies.", e.name, e.supplies));
        } else {
            self.note("Victory!");
        }
    }
}
