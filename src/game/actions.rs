use super::*;

#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
pub enum Action {
    Tactic { order: Tactic },
    Move { to: usize },
    Travel { region: usize },
    Inspect { at: usize },
    Interact { at: usize },
    Cast { check: Check, dice: DiceRules, share: bool },
    Roll { count: u8, faces: u16, share: bool },
    Speak { channel: Channel, text: String },
    Treat,
    Rest,
    Party { leader: Option<Id> },
    Follow { leader: Option<Id> },
    Strike,
    Ability { index: usize },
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
    Living { order: Order },
    Challenge { resident: usize },
}
#[derive(Deserialize, Debug)]
pub enum Channel {
    Local,
    Whisper,
    Shout,
    Party,
    Global,
    Direct(Id),
    Letter(Id),
    Radio,
    Telepathy,
    OutOfCharacter,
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
                    | Action::Ability { .. }
                    | Action::Defend
                    | Action::Flee
                    | Action::Tactic {
                        order: Tactic::Cover(_)
                    }
                    | Action::Speak { .. }
                    | Action::Roll { .. }
                    | Action::Cast { .. }
            )
        {
            return Err("Finish the encounter first.");
        }
        if !matches!(
            action,
            Action::Speak { .. } | Action::Roll { .. } | Action::Cast { .. } | Action::Living { order: Order::Vote }
        ) {
            a.resting = None;
            a.withdraw_consent();
        }
        if matches!(action, Action::Move { .. } | Action::Follow { .. }) {
            a.interrupt_work(&s.living, false);
        }
        let pos = a.at;
        let region = a.region;
        let map = &self.regions[region];
        let who = a.name.clone();
        let party = a.party;
        match action {
            Action::Tactic { order } => self.tactic(id, order, bp, now)?,
            Action::Resolve { choice } => self.resolve(id, bp, choice)?,
            Action::Train { skill } => self.begin(id, Task::Train(skill), bp)?,
            Action::Living { order } => self.living_order(id, bp, order)?,
            Action::Learn { talent } => {
                if map.tiles[pos] != Tile::Camp {
                    return Err("Learn at camp.");
                }
                a.unlock(talent, bp)?;
            }
            Action::Consume { slot } => a.consume(slot, bp)?,
            Action::Challenge { resident } => {
                let at = self.hostile_at(id, bp, resident)?;
                return self.engage(id, at, now, bp, Some(resident));
            }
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
                let followers: Vec<_> = if party.is_none() {
                    Vec::new()
                } else {
                    self.actors
                        .iter()
                        .filter(|(uid, b)| {
                            b.follow == Some(id)
                                && b.party == party
                                && b.region == region
                                && b.ready <= now
                                && distance(b.at, pos) <= 2
                                && self.fight(**uid).is_none()
                                && b.hp > 0
                                && b.online(now)
                        })
                        .filter_map(|(uid, b)| b.stance.formation.step(map, b.at, pos, to).map(|next| (*uid, next)))
                        .collect()
                };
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
                    follower.interrupt_work(&s.living, false);
                    self.observe(uid, bp)
                }
            }
            Action::Travel { region: next } => self.begin(id, Task::Travel(next), bp)?,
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
                    return self.engage(id, at, now, bp, None);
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
                            return self.engage(id, at, now, bp, None);
                        }
                        a.note("The gate swings open.");
                        Trigger::Open
                    }
                    Tile::Guard => return self.engage(id, at, now, bp, None),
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
                for member in self
                    .actors
                    .values_mut()
                    .filter(|b| b.party.is_some() && (b.party == party || b.party == leader))
                {
                    member.withdraw_consent();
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
            Action::Cast { check, dice, share } => {
                dice.validate()?;
                let (_, summary) = dice.check(check, 0, 10);
                let text = format!("{who} · Practice roll · {summary}");
                for (uid, b) in &mut self.actors {
                    if *uid == id || (share && party.is_some() && b.party == party) {
                        b.note(&text)
                    }
                }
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
            Action::Speak { channel, text } => self.speak(id, bp, channel, text, now)?,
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
                if !a.personal.work.is_empty() || a.supplies < u16::from(s.living.rest_cost) {
                    return Err("Finish other work and gather supplies before resting.");
                }
                a.supplies -= u16::from(s.living.rest_cost);
                a.follow = None;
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
                    b.interrupt_work(&s.living, true);
                    self.witness(id, bp, -2, false, "attacked another traveler");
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
            Action::Strike | Action::Ability { .. } | Action::Defend | Action::Flee => {
                let index = fighting.ok_or("No active encounter.")?;
                let f = &mut self.fights[index];
                let fight_at = f.at;
                let enemy = s.adventure.adversary(f.region, f.at);
                if f.queue[0] != id {
                    return Err("Wait for your turn.");
                }
                if matches!(action, Action::Flee) {
                    f.queue.pop_front();
                    a.at = START;
                    a.note("Retreated to camp.");
                    a.supplies = a.supplies.saturating_sub(1);
                } else {
                    let mut shield = 0;
                    let attacking = !matches!(action, Action::Defend);
                    if attacking {
                        let (damage, guard) = if let Action::Ability { index } = action {
                            a.ability(index, bp)?
                        } else {
                            let pass = a.test_skill(Skill::Force, 0, bp);
                            (if pass { 6 } else { 2 }, 0)
                        };
                        shield = guard;
                        f.enemy_hp = f.enemy_hp.saturating_sub(damage);
                        a.note(format!("You dealt {damage} damage."));
                    } else {
                        a.heal(2);
                        a.note("You brace and recover two health.")
                    }
                    if f.enemy_hp == 0 {
                        let won = self.fights.remove(index);
                        if let Some(resident) = won.resident {
                            self.set_removed(bp, resident, true)?;
                        } else {
                            let tile = self.regions[region].tiles[won.at];
                            if matches!(tile, Tile::Guard | Tile::Gate) {
                                self.regions[region].tiles[won.at] = Tile::Floor;
                            }
                            // The final blow opens one gate before the party receives defeat credit.
                            if tile == Tile::Gate {
                                a.note("The gate gives way.");
                                self.trigger(id, bp, Trigger::Open);
                            }
                        }
                        for uid in won.queue {
                            let b = self.actors.get_mut(&uid).unwrap();
                            b.victory(enemy, bp);
                            self.trigger_encounter(uid, bp, Trigger::Defeat, won.resident);
                        }
                    } else {
                        f.queue.rotate_left(1);
                        if attacking && a.retaliate(enemy, shield, self.time) {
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
    fn engage(&mut self, id: Id, at: usize, now: u64, bp: &Blueprint, resident: Option<usize>) -> Outcome {
        let a = self.actors.get_mut(&id).unwrap();
        let region = a.region;
        a.stance.hidden = false;
        let enemy = bp.settings.adventure.adversary(region, at);
        if self
            .fights
            .iter()
            .any(|f| f.at == at && f.region == region && f.resident != resident)
        {
            return Err("Choose the active encounter.");
        }
        a.interrupt_work(&bp.settings.living, true);
        let opponent = resident.map_or(enemy.map_or(&bp.enemy, |e| &e.name), |i| {
            &bp.settings.living.residents[i].name
        });
        a.note(format!("Encounter · {opponent}"));
        a.follow = None;
        if let Some(f) = self.fights.iter_mut().find(|f| f.at == at && f.region == region) {
            f.queue.push_back(id)
        } else {
            self.fights.push(Fight {
                resident,
                region,
                at,
                enemy_hp: enemy.map_or(12, |e| e.health),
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
