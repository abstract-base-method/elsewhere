use super::*;

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
pub enum Timeout {
    Skip,
    #[default]
    Brace,
    Retreat,
    Survive,
    Delegate,
}
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
pub enum Formation {
    #[default]
    Trail,
    Left,
    Right,
    Rear,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Tactics {
    pub timeout: Timeout,
    pub grace: u16,
    pub hold_logout: bool,
    pub consent: bool,
    pub theft: bool,
    pub sabotage: bool,
    pub looting: bool,
    pub safe_camps: bool,
    pub protect_allies: bool,
    pub friendly_fire: bool,
    pub infamy: u8,
    pub stealth: bool,
    pub memory: bool,
    pub darkvision: bool,
    pub night_penalty: u8,
    pub fog_penalty: u8,
}
impl Default for Tactics {
    fn default() -> Self {
        Self {
            timeout: Timeout::Brace,
            grace: 0,
            hold_logout: true,
            consent: true,
            theft: false,
            sabotage: false,
            looting: false,
            safe_camps: true,
            protect_allies: true,
            friendly_fire: false,
            infamy: 1,
            stealth: true,
            memory: true,
            darkvision: false,
            night_penalty: 1,
            fog_penalty: 2,
        }
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Stance {
    pub consent: bool,
    pub hidden: bool,
    pub formation: Formation,
    pub delegate: Option<Id>,
    pub alert_until: u64,
}
#[derive(Clone, Copy, Debug, Deserialize)]
pub enum Tactic {
    Consent(bool),
    Sneak(bool),
    Search,
    Formation(Formation),
    Delegate(Option<Id>),
    Cover(Id),
    Steal(Id),
    Sabotage(Id),
    Loot(Id),
}

impl World {
    pub(super) fn discern(&self, viewer: Id, target: Id, now: u64) -> bool {
        let a = &self.actors[&viewer];
        let b = &self.actors[&target];
        !b.stance.hidden
            || a.stance.alert_until > now
            || distance(a.at, b.at) <= 1
            || a.party.is_some() && a.party == b.party
    }

    pub(super) fn tactic(&mut self, id: Id, order: Tactic, bp: &Blueprint, now: u64) -> Outcome {
        let rules = &bp.settings.tactics;
        let a = &self.actors[&id];
        let party = a.party;
        match order {
            Tactic::Consent(consent) => self.actors.get_mut(&id).unwrap().stance.consent = consent,
            Tactic::Sneak(hidden) => {
                if !rules.stealth {
                    return Err("Stealth is disabled.");
                }
                self.actors.get_mut(&id).unwrap().stance.hidden = hidden;
            }
            Tactic::Search => {
                let (success, summary) = bp.settings.test(a.journey.skills[2].min(5));
                let a = self.actors.get_mut(&id).unwrap();
                a.note(summary);
                a.ready = now + 2000;
                if success {
                    a.stance.alert_until = now + 15000;
                    a.note("Keen sight for fifteen seconds.");
                }
            }
            Tactic::Formation(f) => self.actors.get_mut(&id).unwrap().stance.formation = f,
            Tactic::Delegate(target) => {
                if rules.timeout != Timeout::Delegate {
                    return Err("Delegation is disabled.");
                }
                if let Some(other) = target
                    && (!self.can_identify(id, other, bp, now) || party.is_none() || self.actors[&other].party != party)
                {
                    return Err("Choose a visible party member.");
                }
                self.actors.get_mut(&id).unwrap().stance.delegate = target;
            }
            Tactic::Cover(other) => {
                let index = self.fight(other).ok_or("No delegated turn.")?;
                let ally = &self.actors[&other];
                if rules.timeout != Timeout::Delegate
                    || ally.stance.delegate != Some(id)
                    || ally.online(now)
                    || party.is_none()
                    || ally.party != party
                    || a.region != ally.region
                    || self.fights[index].queue.front() != Some(&other)
                    || now > self.fights[index].deadline + u64::from(rules.grace) * 1000
                {
                    return Err("No delegated turn.");
                }
                let f = &mut self.fights[index];
                f.queue.rotate_left(1);
                f.deadline = now + u64::from(bp.settings.turn_seconds) * 1000;
                let ally = self.actors.get_mut(&other).unwrap();
                ally.heal(2);
                ally.note("Your designated ally took a defensive turn for you.");
            }
            Tactic::Steal(target) | Tactic::Sabotage(target) | Tactic::Loot(target) => {
                self.hostility(id, target, bp, now)?;
                let victim = &self.actors[&target];
                let allowed = match order {
                    Tactic::Steal(_) => rules.theft && victim.hp > 0,
                    Tactic::Sabotage(_) => rules.sabotage && victim.hp > 0,
                    _ => rules.looting && victim.hp == 0,
                };
                if !allowed || victim.supplies == 0 {
                    return Err("No eligible supplies.");
                }
                let name = a.name.clone();
                let victim = self.actors.get_mut(&target).unwrap();
                victim.supplies -= 1;
                let destroyed = matches!(order, Tactic::Sabotage(_));
                victim.note(format!(
                    "{name} {} one supply.",
                    if destroyed { "destroyed" } else { "took" }
                ));
                let a = self.actors.get_mut(&id).unwrap();
                if !destroyed {
                    a.supplies = a.supplies.saturating_add(1);
                }
                a.note(if destroyed {
                    "Supply sabotaged."
                } else {
                    "Supply captured."
                });
                self.penalize(id, rules, now);
            }
        }
        Ok(())
    }

    pub(super) fn hostility(&self, id: Id, target: Id, bp: &Blueprint, now: u64) -> Outcome {
        if !self.can_identify(id, target, bp, now) {
            return Err("Out of reach.");
        }
        let a = &self.actors[&id];
        let b = &self.actors[&target];
        let t = &bp.settings.tactics;
        let map = &self.regions[a.region];
        if distance(a.at, b.at) > 1
            || self.fight(target).is_some()
            || t.safe_camps && (map.tiles[b.at] == Tile::Camp || map.tiles[a.at] == Tile::Camp)
            || t.consent && !(a.stance.consent && b.stance.consent)
            || !t.friendly_fire && a.party.is_some() && a.party == b.party
            || t.protect_allies
                && a.journey
                    .standing
                    .iter()
                    .any(|(name, value)| *value > 0 && b.journey.standing.get(name).is_some_and(|v| *v > 0))
        {
            return Err("Hostility forbidden.");
        }
        Ok(())
    }

    pub(super) fn penalize(&mut self, id: Id, rules: &Tactics, now: u64) {
        let a = self.actors.get_mut(&id).unwrap();
        a.ready = now + 2000;
        a.stance.hidden = false;
        a.reputation = a.reputation.saturating_sub(i16::from(rules.infamy));
    }

    pub(super) fn expire_turns(&mut self, s: &Settings, now: u64) {
        let t = &s.tactics;
        for f in &mut self.fights {
            let uid = f.queue[0];
            let a = self.actors.get_mut(&uid).unwrap();
            let offline = !a.online(now);
            let expired = offline && !t.hold_logout && now >= a.last_seen + 35000 + u64::from(s.safe_seconds) * 1000;
            if !expired && now < f.deadline + if offline { u64::from(t.grace) * 1000 } else { 0 } {
                continue;
            }
            let response = if expired {
                Timeout::Retreat
            } else if offline {
                t.timeout
            } else {
                Timeout::Brace
            };
            let flee = response == Timeout::Retreat || response == Timeout::Survive && a.hp <= 5;
            if flee {
                f.queue.pop_front();
                a.at = START;
                a.supplies = a.supplies.saturating_sub(1);
                a.note("You withdrew to camp while disconnected.");
            } else {
                if response == Timeout::Skip {
                    a.retaliate(s.adventure.adversary(f.region, f.at), 0, self.time);
                    a.note("Turn skipped. You were struck.");
                } else if response == Timeout::Survive && a.supplies > 0 && a.hp < 12 {
                    a.supplies -= 1;
                    a.heal(5);
                    a.note("You used a supply for emergency care.");
                } else {
                    a.hp = a.hp.saturating_sub(1);
                    a.note("Time expired. You braced for the attack.");
                }
                f.queue.rotate_left(1);
            }
            f.deadline = now + u64::from(s.turn_seconds) * 1000;
        }
        self.fights.retain(|f| !f.queue.is_empty());
    }
}

impl Formation {
    pub(super) fn step(self, map: &Region, at: usize, old: usize, to: usize) -> Option<usize> {
        let (dx, dy) = (
            (to % WIDTH) as isize - (old % WIDTH) as isize,
            (to / WIDTH) as isize - (old / WIDTH) as isize,
        );
        let (x, y) = match self {
            Formation::Trail => (-dx, -dy),
            Formation::Left => (dy, -dx),
            Formation::Right => (-dy, dx),
            Formation::Rear => (-2 * dx, -2 * dy),
        };
        let x = (to % WIDTH) as isize + x;
        let y = (to / WIDTH) as isize + y;
        let legal = |i: usize| adjacent(at, i) && !map.tiles[i].solid();
        if x >= 0 && y >= 0 && x < WIDTH as isize && y < (SIZE / WIDTH) as isize {
            let goal = y as usize * WIDTH + x as usize;
            if at == goal {
                return None;
            }
            if legal(goal) {
                return Some(goal);
            }
        }
        legal(old).then_some(old)
    }
}

impl Tactics {
    pub(super) fn player_controls(&self) -> Value {
        json!({
            "timeout":self.timeout,"consent":self.consent,"theft":self.theft,
            "looting":self.looting,"sabotage":self.sabotage,"stealth":self.stealth
        })
    }
}
