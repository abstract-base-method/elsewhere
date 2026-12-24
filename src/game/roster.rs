use super::*;
use std::collections::BTreeSet;

// Official account ids remain the ids of primary characters. Other ids count
// down inside JavaScript's exact integer range and never become account ids.
const LAST_ACTOR: Id = (1 << 53) - 1;

#[derive(Default, Clone, Serialize, Deserialize)]
pub struct Roster {
    #[serde(default)]
    pub(super) blocked: BTreeSet<Id>,
    owners: BTreeMap<Id, Id>,
    focus: BTreeMap<Id, Id>,
    loans: BTreeMap<Id, Id>,
    pub assignments: BTreeMap<Id, usize>,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "task")]
pub enum RosterOrder {
    Recruit {
        character: String,
        class: usize,
        profile: Option<Profile>,
        companion: bool,
    },
    Focus {
        actor: Id,
    },
    Share {
        actor: Id,
        target: Option<Id>,
    },
    Direct {
        actor: Id,
        order: CompanionOrder,
    },
}
#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
pub enum CompanionOrder {
    Move { to: usize },
    Strike,
    Defend,
    Flee,
    Treat,
}
impl From<CompanionOrder> for Action {
    fn from(order: CompanionOrder) -> Self {
        match order {
            CompanionOrder::Move { to } => Self::Move { to },
            CompanionOrder::Strike => Self::Strike,
            CompanionOrder::Defend => Self::Defend,
            CompanionOrder::Flee => Self::Flee,
            CompanionOrder::Treat => Self::Treat,
        }
    }
}

impl World {
    pub fn owner_of(&self, actor: Id) -> Id {
        self.roster.owners.get(&actor).copied().unwrap_or(actor)
    }

    fn controls(&self, user: Id, actor: Id) -> bool {
        self.actors.contains_key(&actor)
            && (self.owner_of(actor) == user || self.roster.loans.get(&actor) == Some(&user))
    }

    pub fn focus(&self, user: Id) -> Id {
        self.roster
            .focus
            .get(&user)
            .copied()
            .filter(|&id| self.controls(user, id))
            .unwrap_or(user)
    }

    pub fn assign(&mut self, user: Id, preset: Option<usize>, bp: &Blueprint) -> Outcome {
        if self.actors.contains_key(&user) {
            return Err("Assign characters before first entry.");
        }
        if let Some(index) = preset {
            if index >= bp.roster.presets.len() {
                return Err("Unknown preset.");
            }
            self.roster.assignments.insert(user, index);
        } else {
            self.roster.assignments.remove(&user);
        }
        Ok(())
    }

    pub fn set_blocked(&mut self, player: Id, blocked: bool) {
        if !blocked {
            for id in self.owned(player).collect::<Vec<_>>() {
                self.roster.blocked.remove(&id);
            }
            return;
        }
        self.revoke_shares(player);
        let ids: BTreeSet<_> = self.owned(player).collect();
        self.roster.blocked.extend(&ids);
        for (&id, actor) in &mut self.actors {
            if ids.contains(&id) || actor.party.is_some_and(|leader| ids.contains(&leader)) {
                actor.party = None;
                actor.follow = None;
                actor.stance.delegate = None;
                actor.withdraw_consent();
            }
            if ids.contains(&id) {
                actor.last_seen = 0;
            }
        }
        for fight in &mut self.fights {
            fight.queue.retain(|id| !ids.contains(id));
        }
        self.fights.retain(|fight| !fight.queue.is_empty());
    }

    pub fn restore_access(&mut self, blocked: Vec<Id>) {
        self.clear_shares();
        self.roster.blocked.clear();
        for player in blocked {
            self.set_blocked(player, true);
        }
    }

    pub fn clear_shares(&mut self) {
        self.roster.loans.clear();
        self.roster
            .focus
            .retain(|user, actor| self.roster.owners.get(actor).unwrap_or(actor) == user);
    }

    pub fn revoke_shares(&mut self, user: Id) {
        let affected: Vec<_> = self
            .roster
            .loans
            .iter()
            .filter(|(actor, guest)| **guest == user || self.owner_of(**actor) == user)
            .map(|(&actor, _)| actor)
            .collect();
        for actor in affected {
            self.revoke(actor);
        }
    }

    fn revoke(&mut self, actor: Id) -> Option<Id> {
        let guest = self.roster.loans.remove(&actor)?;
        if self.roster.focus.get(&guest) == Some(&actor) {
            self.roster.focus.remove(&guest);
        }
        Some(guest)
    }

    fn owned(&self, user: Id) -> impl Iterator<Item = Id> + '_ {
        std::iter::once(user).chain(
            self.roster
                .owners
                .iter()
                .filter_map(move |(&id, &owner)| (owner == user).then_some(id)),
        )
    }

    pub fn roster_sheet(&self, user: Id, bp: &Blueprint) -> Value {
        let heroes: Vec<_> = self
            .owned(user)
            .chain(
                self.roster
                    .loans
                    .iter()
                    .filter_map(|(&actor, &guest)| (guest == user).then_some(actor)),
            )
            .filter_map(|id| {
                let a = self.actors.get(&id)?;
                let mine = self.owner_of(id) == user;
                Some(json!({
                    "id":id,"name":a.name,"mine":mine,"companion":a.build.companion,
                    "shared":mine && self.roster.loans.contains_key(&id),
                    "hp":a.hp,"at":a.at,"region":a.region,"fighting":self.fight(id).is_some()
                }))
            })
            .collect();
        json!({"heroes":heroes,"assigned":self.roster.assignments.get(&user),"rules":bp.roster})
    }

    // Map avatar observations onto authorized accounts before channel delivery.
    pub fn recipients(&self, mut changed: BTreeSet<Id>, source: Id, account: Id) -> BTreeSet<Id> {
        if self.roster.owners.is_empty() && self.roster.loans.is_empty() {
            return changed;
        }
        changed.insert(source);
        let mut accounts = BTreeSet::new();
        for id in changed {
            let owner = self.owner_of(id);
            if owner != account {
                accounts.insert(owner);
            }
            if let Some(&guest) = self.roster.loans.get(&id)
                && guest != account
                && self.focus(guest) == id
            {
                accounts.insert(guest);
            }
        }
        accounts
    }

    pub fn touch_company(&mut self, user: Id, leaving: bool, bp: &Blueprint, now: u64) {
        if !bp.roster.simultaneous {
            return;
        }
        let ids: Vec<_> = self.owned(user).collect();
        for id in ids {
            if let Some(a) = self.actors.get_mut(&id) {
                a.last_seen = if leaving { now.saturating_sub(35_000) } else { now };
            }
        }
    }

    pub fn command_roster(&mut self, user: Id, order: RosterOrder, bp: &Blueprint, now: u64) -> Outcome<BTreeSet<Id>> {
        let active = self.focus(user);
        let a = self.actors.get(&active).ok_or("Create your character first.")?;
        let rules = &bp.roster;
        let mut wake = BTreeSet::new();
        match order {
            RosterOrder::Share { actor, target } => {
                if self.owner_of(actor) != user || !self.actors.contains_key(&actor) || !rules.sharing {
                    return Err("Sharing unavailable.");
                }
                if let Some(target) = target
                    && (actor != active
                        || self.owner_of(target) != target
                        || target == user
                        || !self.can_identify(actor, target, bp, now))
                {
                    return Err("Choose a nearby player.");
                }
                if let Some(previous) = self.revoke(actor) {
                    wake.insert(previous);
                }
                if let Some(target) = target {
                    self.roster.loans.insert(actor, target);
                    wake.insert(target);
                }
            }
            RosterOrder::Focus { actor } => {
                if !self.controls(user, actor) {
                    return Err("You cannot control this character.");
                }
                if !rules.simultaneous
                    && self.owner_of(active) == user
                    && a.hp > 0
                    && (self.fight(active).is_some()
                        || self.regions[a.region].tiles[a.at] != Tile::Camp
                        || a.resting.is_some()
                        || !a.personal.work.is_empty())
                {
                    return Err("Switch at camp outside combat and activities.");
                }
                if !rules.simultaneous && self.owner_of(active) == user {
                    self.actors.get_mut(&active).unwrap().last_seen = now.saturating_sub(35_000);
                }
                self.roster.focus.insert(user, actor);
                self.actors.get_mut(&actor).unwrap().last_seen = now;
            }
            RosterOrder::Recruit {
                character,
                class,
                profile,
                companion,
            } => {
                if self.paused
                    || self.owner_of(active) != user
                    || !bp.settings.customize
                    || self.owned(user).count() >= usize::from(rules.slots)
                    || rules.creation == Creation::Assigned
                    || self.fight(active).is_some()
                    || a.resting.is_some()
                    || !a.personal.work.is_empty()
                    || a.hp == 0
                    || self.regions[a.region].tiles[a.at] != Tile::Camp
                    || (companion && (!rules.companions || !rules.simultaneous))
                {
                    return Err("Check your roster allowance and return to camp.");
                }
                let at = a.at;
                let region = a.region;
                let party = a.party;
                let id = LAST_ACTOR - self.roster.owners.len() as u64;
                if self.actors.contains_key(&id) {
                    return Err("Character id unavailable.");
                }
                self.enter_with_profile(id, &character, class, profile, bp, now)?;
                self.roster.owners.insert(id, user);
                let recruit = self.actors.get_mut(&id).unwrap();
                recruit.at = at;
                recruit.region = region;
                recruit.memory.clear();
                recruit.build.companion = companion;
                if !rules.simultaneous {
                    recruit.last_seen = now.saturating_sub(35_000);
                }
                if companion {
                    recruit.party = party.or(Some(active));
                    recruit.follow = Some(active);
                    if party.is_none() {
                        self.actors.get_mut(&active).unwrap().party = Some(active);
                    }
                }
                self.observe(id, bp);
            }
            RosterOrder::Direct { actor, order } => {
                if !rules.simultaneous || self.owner_of(actor) != user || !self.actors.contains_key(&actor) {
                    return Err("Parallel control unavailable.");
                }
                self.act(actor, order.into(), bp, now)?;
                wake.insert(self.owner_of(actor));
            }
        }
        wake.remove(&user);
        Ok(wake)
    }
}
