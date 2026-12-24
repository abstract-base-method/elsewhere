use super::*;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Activity {
    pub minutes: u16,
    pub cost: u8,
    pub offline: bool,
    pub interrupt: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Task {
    Craft,
    Research,
    Train(Skill),
    Travel(usize),
}

impl Task {
    fn plan(self, l: &Living) -> Activity {
        match self {
            Task::Craft => l.craft,
            Task::Research => l.research,
            Task::Train(_) => l.training,
            Task::Travel(_) => l.travel,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Work {
    pub task: Task,
    pub end: u64,
}

impl Actor {
    pub fn interrupt_work(&mut self, l: &Living, force: bool) {
        self.personal.consent = false;
        if self.personal.work.is_empty() {
            return;
        }
        let before = self.personal.work.len();
        self.personal.work.retain(|w| !force && !w.task.plan(l).interrupt);
        if before != self.personal.work.len() {
            self.note("Your activity was interrupted.");
        }
    }
}

impl World {
    pub(in crate::game) fn begin(&mut self, id: Id, task: Task, bp: &Blueprint) -> Outcome {
        let l = &bp.settings.living;
        let plan = task.plan(l);
        let a = self.actors.get_mut(&id).unwrap();
        if !plan.enabled || a.supplies < u16::from(plan.cost) {
            return Err("Activity unavailable or insufficient supplies.");
        }
        if a.personal.work.len() >= usize::from(l.slots)
            || a.personal.work.iter().any(|w| {
                matches!(w.task, Task::Travel(_)) || std::mem::discriminant(&w.task) == std::mem::discriminant(&task)
            })
        {
            return Err("Finish or cancel an existing activity first.");
        }
        let tile = self.regions[a.region].tiles[a.at];
        if let Task::Travel(region) = task {
            bp.arrival(a.region, a.at, region)?;
            if region >= self.regions.len() || !matches!(tile, Tile::Camp | Tile::Exit) || !a.personal.work.is_empty() {
                return Err("Travel alone from a camp or exit after finishing other work.");
            }
        } else if tile != Tile::Camp {
            return Err("Begin this activity at camp.");
        }
        if let Task::Train(skill) = task
            && (!bp.settings.progression || a.journey.skills[skill as usize] >= bp.roster.skill_cap)
        {
            return Err("Training unavailable.");
        }
        a.resting = None;
        a.follow = None;
        a.personal.consent = false;
        if !matches!(task, Task::Train(_)) {
            a.supplies -= u16::from(plan.cost);
        }
        if plan.minutes == 0 {
            self.complete_task(id, task, bp);
        } else {
            a.personal.work.push(Work {
                task,
                end: self.time + u64::from(plan.minutes) * MINUTE,
            });
            a.note(format!("Started {task:?}."));
        }
        Ok(())
    }

    fn complete_task(&mut self, id: Id, task: Task, bp: &Blueprint) {
        let a = self.actors.get_mut(&id).unwrap();
        a.personal.consent = false;
        match task {
            Task::Craft => {
                a.supplies = a.supplies.saturating_add(2);
                a.note("Crafted two supplies.");
            }
            Task::Research => {
                if let Some(index) = (0..bp.settings.living.languages.len()).find(|i| !a.personal.learned.contains(i)) {
                    a.personal.learned.push(index);
                    a.note(format!("Learned {}.", bp.settings.living.languages[index]));
                } else {
                    a.earn(3, &bp.settings);
                    a.note("Research complete.");
                }
            }
            Task::Train(skill) => {
                if let Err(reason) = self.practice(id, skill, bp) {
                    self.actors.get_mut(&id).unwrap().note(reason);
                }
            }
            Task::Travel(next) => {
                let Ok(landing) = bp.arrival(a.region, a.at, next) else {
                    a.note("You left the departure point.");
                    return;
                };
                self.regions[next].discover(bp.seed.wrapping_add(next as u32));
                a.region = next;
                a.at = landing;
                a.follow = None;
                a.note(format!("Arrived in {}.", self.regions[next].name));
                self.observe(id, bp);
            }
        }
    }

    pub(in crate::game) fn advance_tasks(&mut self, bp: &Blueprint, elapsed: u64, active: bool) {
        let l = &bp.settings.living;
        let mut completed = vec![];
        for (&id, a) in &mut self.actors {
            if a.hp == 0 {
                a.interrupt_work(l, true);
                continue;
            }
            let offline = !a.online(self.last_tick);
            if offline
                && !l.rest_offline
                && let Some(end) = &mut a.resting
            {
                *end = end.saturating_add(elapsed);
            }
            if a.personal.work.is_empty() {
                continue;
            }
            a.personal.work.retain_mut(|w| {
                if offline && !w.task.plan(l).offline {
                    w.end = w.end.saturating_add(elapsed);
                }
                if !active
                    && matches!(bp.settings.persistence, Persistence::Hybrid)
                    && matches!(w.task, Task::Travel(_))
                {
                    return true;
                }
                if w.end > self.time {
                    return true;
                }
                completed.push((id, w.task));
                false
            });
        }
        for (id, task) in completed {
            if self.fight(id).is_none() {
                self.complete_task(id, task, bp);
            } else {
                self.actors
                    .get_mut(&id)
                    .unwrap()
                    .note("Combat interrupted your activity.");
            }
        }
    }

    pub(super) fn vote(&mut self, id: Id, bp: &Blueprint) -> Outcome {
        let a = &self.actors[&id];
        let leader = a.party.ok_or("Create or join a party first.")?;
        let region = a.region;
        if !bp.settings.living.expedition_skip
            || self.regions[region].tiles[a.at] != Tile::Camp
            || (a.personal.work.is_empty() && a.resting.is_none())
            || a.supplies == 0
        {
            return Err("Coordinate tasks at camp with one spare supply each.");
        }
        let members: Vec<_> = self
            .actors
            .iter()
            .filter_map(|(&uid, b)| (b.party == Some(leader)).then_some(uid))
            .collect();
        if members.len() < 2
            || members.iter().any(|uid| {
                let b = &self.actors[uid];
                b.region != region
                    || b.at != a.at
                    || b.hp == 0
                    || !b.online(self.last_tick)
                    || b.supplies == 0
                    || (b.personal.work.iter().any(|w| matches!(w.task, Task::Train(_)))
                        && b.supplies <= u16::from(bp.settings.living.training.cost))
                    || self.fight(*uid).is_some()
                    || (b.personal.work.is_empty() && b.resting.is_none())
            })
        {
            return Err("Everyone in the party must be active at the same camp and working or resting.");
        }
        let a = self.actors.get_mut(&id).unwrap();
        a.personal.consent = !a.personal.consent;
        if !members.iter().all(|uid| self.actors[uid].personal.consent) {
            let actor = self.actors.get_mut(&id).unwrap();
            actor.note(if actor.personal.consent {
                "Ready to finish together."
            } else {
                "Withdrew consent."
            });
            return Ok(());
        }
        // Fast-forward only tasks that each participant accepted. The shared clock never changes.
        for uid in members {
            let b = self.actors.get_mut(&uid).unwrap();
            b.supplies -= 1;
            b.personal.consent = false;
            let work = std::mem::take(&mut b.personal.work);
            let rested = b.resting.take().is_some();
            if rested {
                b.hp = 20;
                b.note("The party made camp. Health restored.");
                self.trigger(uid, bp, Trigger::Rest);
            }
            for w in work {
                self.complete_task(uid, w.task, bp);
            }
        }
        Ok(())
    }
}
