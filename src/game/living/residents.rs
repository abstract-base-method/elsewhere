use super::*;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Routine {
    Day,
    Night,
    Patrol,
    Forage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Resident {
    pub name: String,
    pub faction: String,
    #[serde(default, deserialize_with = "super::super::optional_text")]
    pub greeting: String,
    pub region: usize,
    pub home: usize,
    pub work: usize,
    pub routine: Routine,
    pub important: bool,
    #[serde(default)]
    pub dialogue: bool,
    #[serde(default)]
    pub hostile: bool,
    pub sight: u8,
}

impl Resident {
    pub(super) fn valid(&self, bp: &Blueprint) -> bool {
        self.region < bp.regions.len()
            && self.home < SIZE
            && self.work < SIZE
            && !self.name.trim().is_empty()
            && self.name.len() <= 60
            && !self.faction.trim().is_empty()
            && self.faction.len() <= 60
            && self.greeting.len() <= 240
            && self.sight <= 24
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
pub enum Directive {
    #[default]
    Resume,
    Home,
    Work,
}

#[derive(Default, Clone, Serialize, Deserialize)]
pub(super) struct Mind {
    #[serde(default)]
    removed: bool,
    #[serde(default)]
    fallen: bool,
    at: usize,
    last: u64,
    last_meal: u64,
    duty: Directive,
    hungry: bool,
    line: Option<String>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub(super) struct Bond {
    trust: i16,
    fear: u16,
    visits: u16,
    last_gift: Option<u64>,
    last_rumor: Option<u64>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Rumor {
    when: u64,
    witness: usize,
    report: String,
}

impl Mind {
    fn goal(&self, r: &Resident, time: u64, night: bool) -> usize {
        match self.duty {
            Directive::Home => r.home,
            Directive::Work => r.work,
            Directive::Resume => {
                let at_work = match r.routine {
                    Routine::Day => !night,
                    Routine::Night => night,
                    Routine::Patrol => (time / HOUR).is_multiple_of(2),
                    Routine::Forage => self.hungry,
                };
                if at_work { r.work } else { r.home }
            }
        }
    }

    fn advance(&mut self, r: &Resident, region: &Region, time: u64, night: bool, period: u64) {
        let elapsed = time.saturating_sub(self.last);
        if elapsed < period {
            return;
        }
        let steps = (elapsed / period * period / (5 * MINUTE)).min(SIZE as u64) as usize;
        self.last += elapsed / period * period;
        self.hungry = time.saturating_sub(self.last_meal) >= 6 * HOUR;
        let goal = self.goal(r, time, night);
        if self.at != goal {
            self.at = approach(region, self.at, goal, steps);
        }
        if self.hungry && self.at == r.work {
            self.last_meal = time;
            self.hungry = false;
        }
    }
}

// One bounded path search also handles catch-up after lengthy offline periods.
fn approach(region: &Region, start: usize, goal: usize, steps: usize) -> usize {
    let mut prev = [SIZE; SIZE];
    let mut queue = VecDeque::from([start]);
    prev[start] = start;
    while let Some(at) = queue.pop_front() {
        if at == goal {
            let mut route = vec![];
            let mut tile = goal;
            while tile != start {
                route.push(tile);
                tile = prev[tile];
            }
            return route.get(route.len().saturating_sub(steps)).copied().unwrap_or(start);
        }
        for to in [at + 1, at + WIDTH, at.wrapping_sub(1), at.wrapping_sub(WIDTH)] {
            if adjacent(at, to) && prev[to] == SIZE && !region.tiles[to].solid() {
                prev[to] = at;
                queue.push_back(to);
            }
        }
    }
    start
}

impl World {
    pub(in crate::game) fn seed_population(&mut self, bp: &Blueprint) {
        self.ecology.minds = bp
            .settings
            .living
            .residents
            .iter()
            .map(|r| Mind {
                at: r.home,
                last: self.time,
                last_meal: self.time,
                ..Default::default()
            })
            .collect();
        self.ecology.forgiven = self.time;
    }

    pub(in crate::game) fn advance_society(&mut self, bp: &Blueprint) {
        let l = &bp.settings.living;
        if l.residents.is_empty() {
            return;
        }
        let night = self.night(bp);
        let mut occupied = [false; 8];
        for a in self.actors.values().filter(|a| a.online(self.last_tick)) {
            occupied[a.region] = true;
        }
        for (i, (mind, resident)) in self.ecology.minds.iter_mut().zip(&l.residents).enumerate() {
            if mind.removed || self.fights.iter().any(|f| f.resident == Some(i)) {
                mind.last = self.time;
                continue;
            }
            let area = resident.region;
            let nearby = occupied.get(area + 1) == Some(&true) || (area > 0 && occupied[area - 1]);
            let period = if occupied[area] || resident.important || l.priorities.contains(&area) {
                5 * MINUTE
            } else if nearby {
                30 * MINUTE
            } else {
                6 * HOUR
            };
            mind.advance(resident, &self.regions[area], self.time, night, period);
        }
        self.ecology
            .news
            .retain(|n| self.time.saturating_sub(n.when) <= 14 * DAY);
        let step = u64::from(l.forgiveness_days) * DAY;
        if let Some(count) = self.time.saturating_sub(self.ecology.forgiven).checked_div(step) {
            if count == 0 {
                return;
            }
            self.ecology.forgiven += count * step;
            let fade = count.min(i16::MAX as u64) as i16;
            for a in self.actors.values_mut() {
                for bond in a.personal.bonds.values_mut() {
                    bond.trust = bond.trust.saturating_add(fade).min(0).max(bond.trust);
                    bond.fear = bond.fear.saturating_sub(fade as u16);
                }
                for score in a.journey.standing.values_mut() {
                    *score = score.saturating_sub(score.signum() * fade.min(score.saturating_abs()));
                }
            }
        }
    }

    pub(in crate::game) fn resident_points(&self, bp: &Blueprint) -> Vec<Option<(usize, usize)>> {
        self.ecology
            .minds
            .iter()
            .zip(&bp.settings.living.residents)
            .map(|(m, r)| (!m.removed).then_some((r.region, m.at)))
            .collect()
    }
    pub fn removed_residents(&self) -> Vec<usize> {
        self.ecology
            .minds
            .iter()
            .enumerate()
            .filter_map(|(i, m)| m.removed.then_some(i))
            .collect()
    }

    pub(super) fn quest_loss<'a>(&self, e: &'a Errand) -> Option<&'a Loss> {
        e.loss
            .as_ref()
            .filter(|loss| self.ecology.minds.get(loss.resident).is_some_and(|m| m.fallen))
    }

    pub fn set_removed(&mut self, bp: &Blueprint, resident: usize, removed: bool) -> Outcome {
        if self.fights.iter().any(|f| f.resident == Some(resident)) {
            return Err("Finish the encounter before changing that resident.");
        }
        let mind = self.ecology.minds.get_mut(resident).ok_or("Unknown resident.")?;
        mind.removed = removed;
        mind.last = self.time;
        if !removed || mind.fallen {
            return Ok(());
        }
        mind.fallen = true;
        for (i, e) in bp.settings.living.errands.iter().enumerate() {
            let Some(loss) = e.loss.as_ref().filter(|l| l.resident == resident) else {
                continue;
            };
            if !self.available(e) {
                continue;
            }
            for actor in self.actors.values_mut().filter(|a| a.memory.contains_key(&e.region)) {
                let state = if e.shared {
                    &self.ecology.progress
                } else {
                    &actor.personal.progress
                };
                if state.get(&i) != Some(&2) {
                    actor.note(format!("{} · {}", e.title, loss.outcome));
                }
            }
        }
        Ok(())
    }

    pub(in crate::game) fn hostile_at(&self, id: Id, bp: &Blueprint, index: usize) -> Outcome<usize> {
        let a = &self.actors[&id];
        let r = bp.settings.living.residents.get(index).ok_or("No opponent here.")?;
        let mind = self.ecology.minds.get(index).ok_or("No opponent here.")?;
        if !r.hostile
            || mind.removed
            || r.region != a.region
            || distance(a.at, mind.at) > 1
            || self.regions[r.region].tiles[mind.at].solid()
            || !self.visible(id, bp)[mind.at]
        {
            return Err("No opponent here.");
        }
        Ok(mind.at)
    }

    pub fn direct(&mut self, resident: usize, duty: Directive, line: Option<String>) -> Outcome {
        let mind = self.ecology.minds.get_mut(resident).ok_or("Unknown resident.")?;
        if line.as_ref().is_some_and(|s| s.len() > 240) {
            return Err("Keep dialogue under 240 bytes.");
        }
        mind.duty = duty;
        mind.line = line.filter(|s| !s.trim().is_empty());
        mind.last = self.time.saturating_sub(5 * MINUTE);
        Ok(())
    }

    pub fn dialogue_scene(&self, id: Id, bp: &Blueprint, index: usize) -> Outcome<Value> {
        let a = self.actors.get(&id).ok_or("Enter the world first.")?;
        let l = &bp.settings.living;
        let r = l.residents.get(index).ok_or("No contact here.")?;
        let mind = self.ecology.minds.get(index).ok_or("No contact here.")?;
        if mind.removed
            || self.fights.iter().any(|f| f.resident == Some(index))
            || !r.dialogue
            || a.hp == 0
            || self.fight(id).is_some()
            || r.region != a.region
            || distance(a.at, mind.at) > 1
            || self.regions[r.region].tiles[mind.at].solid()
            || !self.visible(id, bp)[mind.at]
        {
            return Err("Talk to an available resident first.");
        }
        let bond = a
            .personal
            .bonds
            .get(&index)
            .filter(|b| b.visits > 0)
            .ok_or("Talk to the resident first.")?;
        let masked = self.masked(a);
        let standing = a.journey.standing.get(&r.faction).copied().unwrap_or_default();
        if !bond.welcomes(l, standing, masked) {
            return Err("This resident declines to speak.");
        }
        let relationship = (!masked).then(|| json!({"visits":bond.visits,"trust":bond.trust,"fear":bond.fear}));
        Ok(json!({"name":r.name,"faction":r.faction,"hungry":mind.hungry,"relationship":relationship}))
    }

    pub fn resident_scene(&self, bp: &Blueprint, index: usize) -> Outcome<Value> {
        let r = bp.settings.living.residents.get(index).ok_or("Unknown resident.")?;
        let mind = self.ecology.minds.get(index).ok_or("Unknown resident.")?;
        Ok(
            json!({"name":r.name,"faction":r.faction,"routine":r.routine,"hungry":mind.hungry,"duty":mind.duty,"night":self.night(bp),"weather":self.weather(bp)}),
        )
    }

    pub(super) fn masked(&self, a: &Actor) -> bool {
        a.personal.disguise_until > self.time
    }

    pub(super) fn visible_residents(&self, a: &Actor, l: &Living, sight: &[bool]) -> Vec<Value> {
        self.ecology
            .minds
            .iter()
            .zip(&l.residents)
            .enumerate()
            .filter_map(|(i, (mind, r))| {
                if mind.removed
                    || a.region != r.region
                    || !sight[mind.at]
                    || self.regions[r.region].tiles[mind.at].solid()
                {
                    return None;
                }
                let bond = a.personal.bonds.get(&i);
                Some(json!({"id":i,"name":r.name,"faction":r.faction,"at":mind.at,
                "hostile":r.hostile,"dialogue":r.dialogue,"close":distance(a.at,mind.at)<=1,"hungry":mind.hungry,
                "trust":bond.map(|b|b.trust),"fear":bond.map(|b|b.fear),"visits":bond.map(|b|b.visits)}))
            })
            .collect()
    }

    pub(in crate::game) fn witness(&mut self, id: Id, bp: &Blueprint, impact: i8, resolved: bool, event: &str) {
        let l = &bp.settings.living;
        let a = &self.actors[&id];
        let region = a.region;
        let masked = self.masked(a);
        let subject = if masked { "A masked traveler" } else { &a.name };
        let report = format!("{subject} {event} at {}.", self.regions[region].name);
        let a = self.actors.get_mut(&id).unwrap();
        let mut seen = vec![];
        for (i, (mind, r)) in self.ecology.minds.iter().zip(&l.residents).enumerate() {
            if mind.removed
                || r.region != region
                || self.regions[region].tiles[mind.at].solid()
                || !self.regions[region].sees(mind.at, a.at, usize::from(r.sight))
            {
                continue;
            }
            if !masked {
                let bond = a.personal.bonds.entry(i).or_default();
                bond.trust = bond.trust.saturating_add(impact.into());
                if impact < 0 {
                    bond.fear = bond.fear.saturating_add(impact.unsigned_abs().into());
                }
            }
            if seen.contains(&r.faction) {
                continue;
            }
            seen.push(r.faction.clone());
            if !masked
                && !(resolved
                    && bp
                        .chapters
                        .get(region)
                        .is_some_and(|c| c.faction == r.faction && self.resolutions.contains_key(&region)))
            {
                let status = a.journey.standing.entry(r.faction.clone()).or_default();
                *status = status.saturating_add(i16::from(impact));
            }
            if l.rumors {
                self.ecology.news.push_front(Rumor {
                    when: self.time,
                    witness: i,
                    report: report.clone(),
                });
                self.ecology.news.truncate(64);
            }
        }
    }

    pub(super) fn converse(&mut self, id: Id, bp: &Blueprint, index: usize, gift: bool) -> Outcome {
        let l = &bp.settings.living;
        let r = l.residents.get(index).ok_or("No contact here.")?;
        let sight = self.visible(id, bp);
        let mind = self.ecology.minds.get_mut(index).ok_or("No contact here.")?;
        let a = self.actors.get_mut(&id).unwrap();
        if mind.removed
            || !sight[mind.at]
            || self.fights.iter().any(|f| f.resident == Some(index))
            || r.region != a.region
            || distance(a.at, mind.at) > 1
            || self.regions[r.region].tiles[mind.at].solid()
        {
            return Err("Approach the resident first.");
        }
        let bond = a.personal.bonds.entry(index).or_default();
        if gift {
            if a.supplies == 0 || bond.last_gift.is_some_and(|t| self.time.saturating_sub(t) < DAY) {
                return Err("Give one supply per resident per world day.");
            }
            a.supplies -= 1;
            bond.last_gift = Some(self.time);
            bond.trust = bond.trust.saturating_add(if mind.hungry { 3 } else { 1 });
            bond.fear = bond.fear.saturating_sub(1);
            mind.last_meal = self.time;
            mind.hungry = false;
            let standing = a.journey.standing.entry(r.faction.clone()).or_default();
            *standing = standing.saturating_add(1);
        }
        bond.visits = bond.visits.saturating_add(1);
        let standing = a.journey.standing.get(&r.faction).copied().unwrap_or(0);
        let masked = a.personal.disguise_until > self.time;
        let trusted = bond.welcomes(l, standing, masked);
        let greeting = if trusted {
            mind.line.as_deref().unwrap_or(&r.greeting)
        } else {
            "I've heard what you did. Leave me alone."
        };
        let recognition = if trusted && !masked && bond.visits > 1 {
            "Welcome back. "
        } else {
            ""
        };
        let latest = self.ecology.news.iter().find(|n| {
            bond.last_rumor.is_none_or(|t| n.when > t)
                && (n.witness == index
                    || (l.residents[n.witness].faction == r.faction
                        && self.time.saturating_sub(n.when) >= u64::from(l.rumor_hours) * HOUR))
        });
        let rumor = latest.filter(|_| trusted && l.rumors).map(|n| {
            bond.last_rumor = Some(n.when);
            format!("Rumor · {}", n.report)
        });
        a.ready = a.ready.saturating_add(1000);
        a.note(format!("{} · {recognition}{greeting}", r.name));
        if let Some(rumor) = rumor {
            a.note(rumor);
        }
        self.trigger(id, bp, Trigger::Speak);
        Ok(())
    }
}

impl Bond {
    fn welcomes(&self, l: &Living, standing: i16, masked: bool) -> bool {
        masked || (self.trust >= l.minimum_trust && (!l.faction_weight || standing >= 0) && self.fear <= l.max_fear)
    }
}
