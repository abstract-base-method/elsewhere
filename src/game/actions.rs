use super::*;

#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
pub enum Action {
    Tactic { order: Tactic },
    Move { to: usize },
    Travel { region: usize },
    Inspect { at: usize },
    Interact { at: usize },
    Roll { count: u8, faces: u16, share: bool },
    Speak { channel: Channel, text: String },
    Treat,
    Rest,
    Party { leader: Option<Id> },
    Follow { leader: Option<Id> },
    Strike,
    Defend,
    Flee,
    Assist { target: Id },
    Duel { target: Id },
    Heartbeat,
    Leave,
    Resolve { choice: usize },
    Train { skill: Skill },
    Learn { talent: usize },
    Consume { slot: usize },
}
#[derive(Deserialize, Debug)]
pub enum Channel {
    Local,
    Whisper,
    Shout,
    Party,
    Global,
    Direct(Id),
}

impl World {
    pub fn act(&mut self, id: Id, action: Action, bp: &Blueprint, now: u64) -> Outcome {
        let s = &bp.settings;
        let fighting = self.fight(id);
        let a = self.actors.get_mut(&id).ok_or("Create your character.")?;
        a.last_seen = now;
        if matches!(action, Action::Leave) {
            a.last_seen = now.saturating_sub(35000);
            return Ok(());
        }
        if matches!(action, Action::Heartbeat) {
            return Ok(());
        }
        if self.paused {
            return Err("This world is paused.");
        }
        if a.hp == 0 {
            return Err("You are down.");
        }
        if a.ready > now {
            return Err("Wait for your previous action.");
        }
        a.ready = now + 150;
        if fighting.is_some()
            && !matches!(
                action,
                Action::Strike
                    | Action::Defend
                    | Action::Flee
                    | Action::Tactic {
                        order: Tactic::Cover(_)
                    }
                    | Action::Speak { .. }
                    | Action::Roll { .. }
            )
        {
            return Err("Finish the encounter first.");
        }
        if !matches!(action, Action::Speak { .. } | Action::Roll { .. }) {
            a.resting = None
        }
        let pos = a.at;
        let region = a.region;
        let map = &self.regions[region];
        let who = a.name.clone();
        let party = a.party;
        match action {
            Action::Tactic { order } => self.tactic(id, order, bp, now)?,
            Action::Resolve { choice } => self.resolve(id, bp, choice)?,
            Action::Train { skill } => self.practice(id, skill, bp)?,
            Action::Learn { talent } => {
                if map.tiles[pos] != Tile::Camp {
                    return Err("Learn at camp.");
                }
                a.unlock(talent, bp)?;
            }
            Action::Consume { slot } => a.consume(slot, bp)?,
            Action::Move { to } => {
                if !adjacent(pos, to) || map.tiles[to].solid() {
                    return Err("That step is blocked.");
                }
                a.at = to;
                a.ready += u64::from(map.height(to).saturating_sub(map.height(pos))) * 100
                    + if a.stance.hidden { 150 } else { 0 };
                a.follow = None;
                if map.tiles[to] == Tile::Grove {
                    a.ready += 200
                }
                let followers: Vec<_> = self
                    .actors
                    .iter()
                    .filter(|(uid, b)| {
                        b.follow == Some(id)
                            && b.party == party
                            && party.is_some()
                            && b.region == region
                            && b.ready <= now
                            && distance(b.at, pos) <= 2
                            && self.fight(**uid).is_none()
                            && b.hp > 0
                            && b.online(now)
                    })
                    .filter_map(|(uid, b)| b.stance.formation.step(map, b.at, pos, to).map(|next| (*uid, next)))
                    .collect();
                for (uid, next) in followers {
                    let follower = self.actors.get_mut(&uid).unwrap();
                    let map = &self.regions[region];
                    follower.ready = now
                        + 150
                        + u64::from(map.height(next).saturating_sub(map.height(follower.at))) * 100
                        + if map.tiles[next] == Tile::Grove { 200 } else { 0 }
                        + if follower.stance.hidden { 150 } else { 0 };
                    follower.at = next;
                    follower.resting = None;
                    self.observe(uid, bp)
                }
            }
            Action::Travel { region: next } => {
                if next >= self.regions.len() || !matches!(map.tiles[pos], Tile::Camp | Tile::Exit) {
                    return Err("Travel from a camp or exit.");
                }
                self.regions[next].discover(bp.seed.wrapping_add(next as u32));
                a.region = next;
                a.at = START;
                a.follow = None;
                a.note(format!("Arrived in {}.", self.regions[next].name));
            }
            Action::Inspect { at } => {
                if !map.sees(pos, at, s.sight as usize) || !self.visible(id, bp)[at] {
                    return Err("Out of sight.");
                }
                let tile = map.tiles[at];
                self.actors
                    .get_mut(&id)
                    .unwrap()
                    .note(format!("{tile:?} · {} steps away", distance(pos, at)));
            }
            Action::Interact { at } => {
                if at >= SIZE || distance(pos, at) > 1 {
                    return Err("Move next to it first.");
                }
                if self.fights.iter().any(|f| f.at == at && f.region == region) {
                    return self.engage(id, at, now, bp);
                }
                let tile = map.tiles[at];
                let change = match tile {
                    Tile::Cache => {
                        a.supplies = a.supplies.saturating_add(2);
                        a.note("Found two supplies.");
                        a.loot(bp);
                        Trigger::Discover
                    }
                    Tile::Guide => {
                        a.ready = now + 3000;
                        self.visit(id, bp);
                        self.trigger(id, bp, Trigger::Speak);
                        self.knockouts(bp);
                        return Ok(());
                    }
                    Tile::Gate => {
                        let pass = a.test_skill(Skill::Finesse, 0, bp);
                        a.ready = now + 1000;
                        if !pass {
                            a.note("The lock resists. A sentry responds!");
                            return self.engage(id, at, now, bp);
                        }
                        a.note("The gate swings open.");
                        Trigger::Open
                    }
                    Tile::Guard => return self.engage(id, at, now, bp),
                    Tile::Beacon => {
                        if !bp.chapters.is_empty() && region >= bp.chapters.len() {
                            return Err("This beacon has no active chapter.");
                        }
                        if bp.chapters.get(region).is_some() {
                            return Err("Choose an outcome in the journal.");
                        }
                        if self.completed {
                            return Err("Already completed.");
                        }
                        self.completed = true;
                        a.note("Objective complete.");
                        Trigger::Finish
                    }
                    Tile::Ruin => {
                        a.note("You recover a relic.");
                        Trigger::Discover
                    }
                    _ => return Err("Nothing to activate here."),
                };
                a.earn(5, s);
                self.regions[region].tiles[at] = Tile::Floor;
                if change == Trigger::Discover {
                    self.find_relic(id, bp);
                }
                self.trigger(id, bp, change);
            }
            Action::Party { leader } => {
                if let Some(uid) = leader
                    && uid != id
                {
                    let b = self.actors.get(&uid).ok_or("No nearby party.")?;
                    if !self.can_identify(id, uid, bp, now)
                        || !b.online(now)
                        || b.party != Some(uid)
                        || b.region != region
                        || distance(b.at, pos) > 1
                    {
                        return Err("Stand by a party leader.");
                    }
                }
                if party == Some(id) {
                    for b in self.actors.values_mut().filter(|b| b.party == Some(id)) {
                        b.stance.delegate = None;
                        b.party = None;
                        b.follow = None;
                    }
                }
                let a = self.actors.get_mut(&id).unwrap();
                a.stance.delegate = None;
                a.party = leader;
                a.follow = None;
                a.note(if leader.is_some() {
                    "Party formed."
                } else {
                    "Left party."
                });
            }
            Action::Follow { leader } => {
                if let Some(uid) = leader
                    && (party != Some(uid) || id == uid)
                {
                    return Err("Join that party first.");
                }
                a.follow = leader;
            }
            Action::Roll { count, faces, share } => {
                let dice = roll(count, faces)?;
                let text = format!("{who} rolled {count}d{faces} · {dice:?} = {}", dice.iter().sum::<u16>());
                for (uid, b) in &mut self.actors {
                    if *uid == id || (share && party.is_some() && b.party == party) {
                        b.note(&text)
                    }
                }
            }
            Action::Speak { channel, text } => {
                if text.trim().is_empty() || text.len() > 500 {
                    return Err("Use 1–500 characters.");
                }
                a.ready = now + 700;
                if matches!(channel, Channel::Global) && !s.allow_global {
                    return Err("Global chat is disabled.");
                }
                if let Channel::Direct(target) = channel
                    && !self.can_identify(id, target, bp, now)
                {
                    return Err("No visible recipient.");
                }
                let radius = s.hearing as usize;
                let sight = self.visible(id, bp);
                for (uid, b) in &mut self.actors {
                    let near = b.region == region;
                    if *uid == id
                        || match channel {
                            Channel::Global => true,
                            Channel::Party => party.is_some() && party == b.party,
                            Channel::Direct(target) => target == *uid && near && sight[b.at],
                            Channel::Whisper => near && distance(b.at, pos) <= 1,
                            Channel::Local => near && distance(b.at, pos) <= radius,
                            Channel::Shout => near && distance(b.at, pos) <= radius * 2,
                        }
                    {
                        b.note(format!("[{channel:?}] {who} · {text}"))
                    }
                }
            }
            Action::Treat => {
                if a.supplies == 0 {
                    return Err("No supplies.");
                }
                a.supplies -= 1;
                a.infected = false;
                a.heal(8);
                a.note("Used a supply to recover.");
            }
            Action::Rest => {
                if map.tiles[pos] != Tile::Camp {
                    return Err("Return to camp.");
                }
                a.resting = Some(self.time + s.rest_seconds as u64 * 1000 * s.clock_rate as u64);
                a.note("Resting. Acting will interrupt your rest.");
            }
            Action::Assist { target } | Action::Duel { target } => {
                let b = self.actors.get(&target).ok_or("Out of reach.")?;
                if !self.present(target, now, bp) || b.region != region || distance(b.at, pos) > 1 || target == id {
                    return Err("Out of reach.");
                }
                let attack = matches!(action, Action::Duel { .. });
                if attack {
                    self.hostility(id, target, bp, now)?;
                    if !s.pvp || b.hp == 0 {
                        return Err("Hostility forbidden.");
                    }
                    self.penalize(id, &s.tactics, now);
                    let b = self.actors.get_mut(&target).unwrap();
                    b.hp = b.hp.saturating_sub(3);
                    b.note(format!("{who} attacked you."));
                    self.trigger(target, bp, Trigger::Wound);
                } else {
                    if b.hp != 0 || !matches!(s.death, Death::Revive) || self.actors[&id].supplies == 0 {
                        return Err("Cannot revive.");
                    }
                    self.actors.get_mut(&id).unwrap().supplies -= 1;
                    let ally = self.actors.get_mut(&target).unwrap();
                    ally.hp = 8;
                    ally.build.fallen = false;
                }
            }
            Action::Strike | Action::Defend | Action::Flee => {
                let index = fighting.ok_or("No active encounter.")?;
                let f = &mut self.fights[index];
                let fight_at = f.at;
                if f.queue[0] != id {
                    return Err("Wait for your turn.");
                }
                if matches!(action, Action::Flee) {
                    f.queue.pop_front();
                    a.at = START;
                    a.note("Retreated to camp.");
                    a.supplies = a.supplies.saturating_sub(1);
                } else {
                    if matches!(action, Action::Strike) {
                        let pass = a.test_skill(Skill::Force, 0, bp);
                        let damage = if pass { 6 } else { 2 };
                        f.enemy_hp = f.enemy_hp.saturating_sub(damage);
                        a.note(format!("You dealt {damage} damage."));
                    } else {
                        a.heal(2);
                        a.note("You brace and recover two health.")
                    }
                    if f.enemy_hp == 0 {
                        let won = self.fights.remove(index);
                        if self.regions[region].tiles[won.at] == Tile::Guard {
                            self.regions[region].tiles[won.at] = Tile::Floor
                        }
                        for uid in won.queue {
                            let b = self.actors.get_mut(&uid).unwrap();
                            b.earn(bp.roster.victory_xp, s);
                            b.note("Victory!");
                            self.trigger(uid, bp, Trigger::Defeat);
                        }
                    } else {
                        f.queue.rotate_left(1);
                        if matches!(action, Action::Strike) {
                            a.hp = a.hp.saturating_sub(3);
                            self.trigger(id, bp, Trigger::Wound)
                        }
                    }
                }
                if let Some(f) = self.fights.get_mut(index)
                    && f.region == region
                    && f.at == fight_at
                {
                    f.deadline = now + u64::from(s.turn_seconds) * 1000
                }
            }
            Action::Heartbeat | Action::Leave => {}
        }
        self.knockouts(bp);
        self.observe(id, bp);
        Ok(())
    }
    fn engage(&mut self, id: Id, at: usize, now: u64, bp: &Blueprint) -> Outcome {
        let a = self.actors.get_mut(&id).unwrap();
        let region = a.region;
        a.stance.hidden = false;
        a.note(format!("Encounter · {}", bp.enemy));
        a.follow = None;
        if let Some(f) = self.fights.iter_mut().find(|f| f.at == at && f.region == region) {
            f.queue.push_back(id)
        } else {
            self.fights.push(Fight {
                region,
                at,
                enemy_hp: 12,
                queue: VecDeque::from([id]),
                deadline: now + u64::from(bp.settings.turn_seconds) * 1000,
            });
        }
        let radius = usize::from(bp.settings.hearing);
        for other in self
            .actors
            .values_mut()
            .filter(|b| b.region == region && distance(b.at, at) <= radius)
        {
            other.note("An alarm rings nearby.")
        }
        Ok(())
    }
}
