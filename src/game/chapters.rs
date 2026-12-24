use super::*;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Skill {
    Force,
    Finesse,
    Insight,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Choice {
    pub label: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub outcome: String,
    pub faction_change: i8,
    pub method: Skill,
    pub cost: u8,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Chapter {
    #[serde(default, deserialize_with = "super::optional_text")]
    pub objective: String,
    pub faction: String,
    pub contact: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub clue: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub relic: String,
    pub choices: Vec<Choice>,
}
impl Chapter {
    pub(super) fn validate(&self) -> Outcome {
        if self.objective.len() > 300
            || self.clue.len() > 300
            || self.faction.len() > 60
            || self.contact.len() > 60
            || self.relic.len() > 60
            || !(1..=4).contains(&self.choices.len())
            || self.choices.iter().any(|c| {
                c.label.trim().is_empty()
                    || c.label.len() > 70
                    || c.outcome.len() > 400
                    || c.faction_change.unsigned_abs() > 20
            })
        {
            return Err("Check the chapter and its choices.");
        }
        Ok(())
    }
}
#[derive(Clone, Serialize, Deserialize, Default, Debug)]
pub struct Journey {
    pub skills: [u16; 3],
    pub standing: BTreeMap<String, i16>,
    pub contacts: BTreeMap<String, u16>,
    pub inventory: Vec<String>,
    pub clues: Vec<usize>,
}
impl World {
    pub(super) fn visit(&mut self, id: Id, bp: &Blueprint) {
        let a = self.actors.get_mut(&id).unwrap();
        if let Some(chapter) = bp.chapters.get(a.region) {
            let visits = a.journey.contacts.entry(chapter.contact.clone()).or_default();
            *visits = visits.saturating_add(1);
            let greeting = if *visits > 1 { "Welcome back." } else { "Traveler." };
            let standing = a.journey.standing.get(&chapter.faction).copied().unwrap_or_default();
            if standing < 0 {
                a.note(format!(
                    "{} · The {} remember your decision.",
                    chapter.contact, chapter.faction
                ));
            } else {
                a.note(format!("{} · {greeting} {}", chapter.contact, chapter.clue));
            }
            if !a.journey.clues.contains(&a.region) {
                a.journey.clues.push(a.region)
            }
        } else {
            a.note(&bp.guide)
        }
    }
    pub(super) fn choices(&self, id: Id, bp: &Blueprint) -> Value {
        let a = &self.actors[&id];
        let Some(chapter) = bp.chapters.get(a.region) else {
            return Value::Null;
        };
        let close = self.regions[a.region]
            .tiles
            .iter()
            .enumerate()
            .any(|(i, t)| *t == Tile::Beacon && distance(i, a.at) <= 1);
        let choices: Vec<_> = chapter
            .choices
            .iter()
            .filter(|_| close && !self.resolutions.contains_key(&a.region))
            .map(|c| json!({"label":c.label,"method":c.method,"cost":c.cost}))
            .collect();
        json!({"title":chapter.objective,"choices":choices,"faction":chapter.faction,"resolved":self.resolutions.contains_key(&a.region)})
    }
    pub(super) fn resolve(&mut self, id: Id, bp: &Blueprint, choice: usize) -> Outcome {
        let a = self.actors.get_mut(&id).unwrap();
        let area = a.region;
        let chapter = bp.chapters.get(area).ok_or("No active chapter.")?;
        let resolution = chapter.choices.get(choice).ok_or("Invalid choice.")?;
        if self.resolutions.contains_key(&area) {
            return Err("Another party resolved this objective.");
        }
        let (at, _) = self.regions[area]
            .tiles
            .iter()
            .enumerate()
            .find(|(i, t)| **t == Tile::Beacon && distance(*i, a.at) <= 1)
            .ok_or("Approach the beacon.")?;
        if a.supplies < u16::from(resolution.cost) {
            return Err("More supplies are required.");
        }
        let skill = resolution.method as usize;
        let bonus = a.level() + a.journey.skills[skill].min(5) + u16::from(a.journey.clues.contains(&area)) * 2;
        let (success, summary) = bp.settings.test(bonus);
        a.note(summary);
        a.ready += 850;
        if !success {
            a.note("Your attempt failed. Try another approach.");
            return Ok(());
        }
        a.supplies -= u16::from(resolution.cost);
        a.earn(12, &bp.settings);
        let faction = chapter.faction.clone();
        let old = *a.journey.standing.get(&faction).unwrap_or(&0);
        a.journey
            .standing
            .insert(faction, old.saturating_add(resolution.faction_change.into()));
        a.note(&resolution.outcome);
        self.resolutions.insert(area, choice);
        self.regions[area].tiles[at] = Tile::Floor;
        self.completed = self.resolutions.len() == bp.chapters.len();
        self.trigger(id, bp, Trigger::Finish);
        Ok(())
    }
    pub(super) fn find_relic(&mut self, id: Id, bp: &Blueprint) {
        let a = self.actors.get_mut(&id).unwrap();
        if let Some(chapter) = bp.chapters.get(a.region)
            && !chapter.relic.is_empty()
            && !a.journey.inventory.contains(&chapter.relic)
        {
            a.journey.inventory.push(chapter.relic.clone());
            a.note(format!("Found · {}", chapter.relic));
        }
    }
    pub(super) fn practice(&mut self, id: Id, skill: Skill, bp: &Blueprint) -> Outcome {
        let a = self.actors.get_mut(&id).unwrap();
        if !bp.settings.progression || a.supplies < 1 || self.regions[a.region].tiles[a.at] != Tile::Camp {
            return Err("Train at camp using one supply.");
        }
        if a.journey.skills[skill as usize] >= 5 {
            return Err("Skill mastered.");
        }
        a.journey.skills[skill as usize] += 1;
        a.supplies -= 1;
        a.note(format!("Practiced {skill:?}."));
        Ok(())
    }
}
