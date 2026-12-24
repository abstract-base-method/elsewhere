use super::*;
use rand::Rng;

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

    pub(super) fn run_schedule(&mut self, bp: &Blueprint) {
        self.run_calendar(&bp.settings.living);
        if !self.schedule.iter().any(|e| e.at <= self.time) {
            return;
        }
        let (mut due, pending): (Vec<_>, Vec<_>) = std::mem::take(&mut self.schedule)
            .into_iter()
            .partition(|e| e.at <= self.time);
        self.schedule = pending;
        // At the same deadline, an antidote must win over a conditional infection effect.
        due.sort_by_key(|e| (e.at, !matches!(bp.rules[e.rule].effect, Effect::Cure), e.rule, e.actor));
        for event in due {
            self.apply(bp, event);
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
