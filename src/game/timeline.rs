use super::*;
use rand::Rng;
use std::collections::BTreeSet;

const HOUR: u64 = 3_600_000;

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
pub enum Condition {
    #[default]
    Always,
    Infected,
    Healthy,
    Wounded,
    AtCamp,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
pub enum Recipients {
    Personal,
    Party,
    Region,
    Faction,
    #[default]
    World,
}

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Scheduled {
    at: u64,
    rule: usize,
    actor: Id,
    region: usize,
}

pub(super) enum Due {
    Letter(Id, String),
    Work(Id, Task),
    Calendar(usize),
    Rule(Scheduled),
    Rest(Id),
    Infection(Id),
}

impl Due {
    // A tie means arrivals have landed. Cures beat conditional damage at that deadline only.
    fn priority(&self, bp: &Blueprint) -> (u8, usize, Id) {
        match *self {
            Self::Letter(id, _) => (0, 0, id),
            Self::Work(id, _) => (1, 0, id),
            Self::Calendar(i) => (2, i, 0),
            Self::Rule(ref e) if matches!(bp.rules[e.rule].effect, Effect::Cure) => (3, e.rule, e.actor),
            Self::Rule(ref e) => (4, e.rule, e.actor),
            Self::Rest(id) => (5, 0, id),
            Self::Infection(id) => (6, 0, id),
        }
    }
}

#[derive(Default)]
pub(super) struct Agenda {
    deadlines: BTreeMap<u64, Vec<Due>>,
    // Rest can itself schedule a delayed rule. Keep its one-per-character limit
    // while an older occurrence is waiting in this tick's queue.
    pending: BTreeSet<(Id, usize)>,
}
impl Agenda {
    pub(super) fn push(&mut self, at: u64, event: Due) {
        self.deadlines.entry(at).or_default().push(event);
    }

    fn rule(&mut self, e: Scheduled) {
        self.pending.insert((e.actor, e.rule));
        self.push(e.at, Due::Rule(e));
    }

    fn infection(&mut self, id: Id, a: &Actor, until: u64) {
        if a.infected
            && a.hp > 0
            && let Some(next) = a.infection_tick.checked_add(HOUR)
            && next <= until
        {
            self.push(next, Due::Infection(id));
        }
    }
}

impl World {
    pub(super) fn trigger(&mut self, id: Id, bp: &Blueprint, when: Trigger) {
        self.trigger_encounter(id, bp, when, None)
    }

    pub(super) fn trigger_encounter(&mut self, id: Id, bp: &Blueprint, when: Trigger, opponent: Option<usize>) {
        self.progress(id, bp, when, opponent);
        for (index, rule) in bp.rules.iter().enumerate().filter(|(_, r)| r.when == when) {
            let player = &self.actors[&id];
            if player.level_with(bp) < rule.min_level.into() || !rand::rng().random_bool(f64::from(rule.chance) / 100.)
            {
                continue;
            }
            let event = Scheduled {
                actor: id,
                region: player.region,
                at: self.time + u64::from(rule.delay_minutes) * 60_000,
                rule: index,
            };
            if rule.delay_minutes == 0 {
                self.apply(bp, event);
            } else if !self.schedule.iter().any(|e| e.actor == id && e.rule == index) {
                // One pending timer per character and rule prevents repeated actions flooding the clock.
                self.schedule.push(event);
            }
        }
    }

    pub(super) fn run_schedule(&mut self, bp: &Blueprint, elapsed: u64, live: bool) {
        let until = self.time;
        let start = until.saturating_sub(elapsed);
        let mut agenda = Agenda::default();
        self.queue_letters(&mut agenda);
        self.queue_tasks(bp, elapsed, live, &mut agenda);
        if live {
            self.queue_calendar(&bp.settings.living, &mut agenda);
            if self.schedule.iter().any(|e| e.at <= until) {
                for event in std::mem::take(&mut self.schedule) {
                    if event.at <= until {
                        agenda.rule(event);
                    } else {
                        self.schedule.push(event);
                    }
                }
            }
            for (&id, a) in &self.actors {
                agenda.infection(id, a, until);
            }
        }
        while let Some((at, mut events)) = agenda.deadlines.pop_first() {
            // Hybrid worlds can hold earlier deadlines. Keep their relative order
            // without counting the held interval toward a newly started timer.
            self.time = at.max(start);
            events.sort_by_key(|e| e.priority(bp));
            for event in events {
                match event {
                    Due::Calendar(i) => self.apply_calendar(&bp.settings.living.calendar[i]),
                    Due::Letter(id, body) => self.actors.get_mut(&id).unwrap().note(body),
                    Due::Work(id, task) => {
                        if self.actors[&id].hp == 0 {
                            continue;
                        }
                        if self.fight(id).is_some() {
                            self.actors
                                .get_mut(&id)
                                .unwrap()
                                .note("Combat interrupted your activity.");
                        } else {
                            self.complete_task(id, task, bp);
                        }
                    }
                    Due::Rule(e) => {
                        let id = e.actor;
                        agenda.pending.remove(&(id, e.rule));
                        let infected = matches!(bp.rules[e.rule].effect, Effect::Infect);
                        self.apply(bp, e);
                        if infected {
                            agenda.infection(id, &self.actors[&id], until);
                        }
                    }
                    Due::Rest(id) => self.finish_rest(id, bp, until, &mut agenda),
                    Due::Infection(id) => {
                        let actor = self.actors.get_mut(&id).unwrap();
                        if !actor.infected || actor.hp == 0 || actor.infection_tick.checked_add(HOUR) != Some(at) {
                            continue;
                        }
                        actor.infection_tick = at;
                        actor.hp -= 1;
                        actor.note("Infection has weakened you.");
                        agenda.infection(id, actor, until);
                    }
                }
            }
        }
        self.time = until;
    }

    fn finish_rest(&mut self, id: Id, bp: &Blueprint, until: u64, agenda: &mut Agenda) {
        let actor = self.actors.get_mut(&id).unwrap();
        if actor.hp == 0 {
            return;
        }
        actor.resting = None;
        actor.hp = 20;
        actor.note("Rest complete. Health restored.");
        let previous = (actor.infected, actor.infection_tick);
        let existing = self.schedule.len();
        self.trigger(id, bp, Trigger::Rest);
        let actor = &self.actors[&id];
        if (actor.infected, actor.infection_tick) != previous {
            agenda.infection(id, actor, until);
        }
        for event in self.schedule.split_off(existing) {
            if agenda.pending.contains(&(id, event.rule)) {
                continue;
            }
            if event.at <= until {
                agenda.rule(event);
            } else {
                self.schedule.push(event);
            }
        }
    }

    fn apply(&mut self, bp: &Blueprint, event: Scheduled) {
        let rule = &bp.rules[event.rule];
        let a = self.actors.get_mut(&event.actor).expect("scheduled character");
        let eligible = match rule.condition {
            Condition::Always => true,
            Condition::Infected => a.infected,
            Condition::Healthy => !a.infected && a.hp == 20,
            Condition::Wounded => a.hp < 20,
            Condition::AtCamp => self.regions[a.region].tiles[a.at] == Tile::Camp,
        };
        if !eligible || (a.hp == 0 && !matches!(rule.effect, Effect::Broadcast)) {
            return;
        }
        if !rule.text.is_empty() && !matches!(rule.effect, Effect::Broadcast) {
            a.note(&rule.text);
        }
        let n = u16::from(rule.amount);
        match rule.effect {
            Effect::Heal => a.heal(n),
            Effect::Harm => a.hp = a.hp.saturating_sub(n),
            Effect::Supply => a.supplies = a.supplies.saturating_add(n),
            Effect::Experience => a.earn(n, &bp.settings),
            Effect::Infect => {
                a.infected = true;
                a.infection_tick = self.time;
            }
            Effect::Cure => a.infected = false,
            Effect::Renown => a.reputation = a.reputation.saturating_add(i16::from(rule.amount)),
            Effect::Broadcast => self.distribute(&event, rule, bp),
        }
    }

    fn distribute(&mut self, event: &Scheduled, rule: &Rule, bp: &Blueprint) {
        if matches!(rule.recipients, Recipients::World) {
            self.ecology.public_event = Some(rule.text.clone());
        }
        let party = self.actors[&event.actor].party;
        let chapter = bp.chapters.get(event.region);
        for (&uid, recipient) in &mut self.actors {
            let included = match rule.recipients {
                Recipients::Personal => uid == event.actor,
                Recipients::Party => uid == event.actor || (party.is_some() && recipient.party == party),
                Recipients::Region => recipient.region == event.region,
                Recipients::Faction => {
                    chapter.is_some_and(|c| recipient.journey.standing.get(&c.faction).is_some_and(|v| *v > 0))
                }
                Recipients::World => true,
            };
            if included {
                recipient.note(&rule.text);
            }
        }
    }
}
