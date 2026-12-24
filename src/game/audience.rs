use super::*;
use std::collections::BTreeSet;

/// Only retain fields that can affect another player's observation of an actor.
#[derive(PartialEq)]
struct Presence {
    hidden: bool,
    region: usize,
    at: usize,
    hp: u16,
    party: Option<Id>,
    present: bool,
}
pub struct Audience {
    people: BTreeMap<Id, (Presence, u64)>,
    tiles: Vec<Vec<Tile>>,
    turns: Vec<VecDeque<Id>>,
    residents: Vec<Option<(usize, usize)>>,
    complete: bool,
}
impl World {
    pub fn present(&self, id: Id, now: u64, bp: &Blueprint) -> bool {
        if self.roster.blocked.contains(&id) {
            return false;
        }
        let a = &self.actors[&id];
        a.online(now)
            || self.fight(id).is_some()
            || (self.regions[a.region].tiles[a.at] != Tile::Camp
                && now < a.last_seen + 35000 + u64::from(bp.settings.safe_seconds) * 1000)
    }
    fn presence(&self, id: Id, bp: &Blueprint) -> Presence {
        let a = &self.actors[&id];
        Presence {
            hidden: a.stance.hidden,
            region: a.region,
            at: a.at,
            hp: a.hp,
            party: a.party,
            present: self.present(id, self.last_tick, bp),
        }
    }
    pub fn audience(&self, bp: &Blueprint) -> Audience {
        Audience {
            people: self
                .actors
                .iter()
                .map(|(&uid, a)| (uid, (self.presence(uid, bp), a.revision)))
                .collect(),
            tiles: self.regions.iter().map(|r| r.tiles.clone()).collect(),
            turns: self.fights.iter().map(|f| f.queue.clone()).collect(),
            residents: self.resident_points(bp),
            complete: self.completed,
        }
    }
}
impl Audience {
    pub fn changed(self, w: &World, bp: &Blueprint, source: Id) -> BTreeSet<Id> {
        let mut changed = BTreeSet::new();
        let mut points = BTreeSet::new();
        let mut concealed = BTreeSet::new();
        for (before, after) in self.residents.into_iter().zip(w.resident_points(bp)) {
            if before != after {
                points.extend(before);
                points.extend(after);
            }
        }
        for (&id, a) in &w.actors {
            let current = w.presence(id, bp);
            if let Some((previous, revision)) = self.people.get(&id) {
                if a.revision != *revision {
                    changed.insert(id);
                }
                if previous == &current {
                    continue;
                }
                if previous.present && previous.hidden {
                    concealed.insert((previous.region, previous.at, previous.party));
                } else if previous.present {
                    points.insert((previous.region, previous.at));
                }
            }
            if current.present && current.hidden {
                concealed.insert((a.region, a.at, a.party));
            } else if current.present {
                points.insert((a.region, a.at));
            }
        }
        for (n, r) in w.regions.iter().enumerate() {
            for (i, t) in r.tiles.iter().enumerate() {
                if *t != self.tiles[n][i] {
                    points.insert((n, i));
                }
            }
        }
        for queue in self.turns.iter().chain(w.fights.iter().map(|f| &f.queue)) {
            if queue.contains(&source) || !self.turns.contains(queue) || !w.fights.iter().any(|f| f.queue == *queue) {
                changed.extend(queue);
            }
        }
        for (&uid, a) in &w.actors {
            if uid == source || !a.online(w.last_tick) {
                changed.remove(&uid);
                continue;
            }
            if self.complete != w.completed {
                changed.insert(uid);
                continue;
            }
            if !points.iter().any(|(region, _)| *region == a.region)
                && !concealed.iter().any(|(region, _, _)| *region == a.region)
            {
                continue;
            }
            let sight = w.visible(uid, bp);
            if points.iter().any(|(region, at)| *region == a.region && sight[*at])
                || concealed.iter().any(|(region, at, party)| {
                    *region == a.region
                        && sight[*at]
                        && (a.stance.alert_until > w.last_tick
                            || distance(a.at, *at) <= 1
                            || party.is_some() && *party == a.party)
                })
            {
                changed.insert(uid);
            }
        }
        changed
    }
}

impl World {
    pub fn can_identify(&self, viewer: Id, target: Id, bp: &Blueprint, now: u64) -> bool {
        let (Some(a), Some(b)) = (self.actors.get(&viewer), self.actors.get(&target)) else {
            return false;
        };
        viewer != target
            && self.discern(viewer, target, now)
            && a.region == b.region
            && self.present(target, now, bp)
            && self.visible(viewer, bp)[b.at]
    }
}
