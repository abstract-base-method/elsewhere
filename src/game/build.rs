use super::*;
use rand::Rng;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default, PartialEq)]
pub enum Creation {
    #[default]
    Free,
    Presets,
    Assigned,
}

#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Origin {
    pub species: Option<String>,
    pub background: Option<String>,
    pub trait_name: Option<String>,
    pub attributes: [u8; 3],
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Hero {
    pub name: String,
    pub class: String,
    pub origin: Origin,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "mode", deny_unknown_fields)]
pub enum Profile {
    Custom { origin: Origin },
    Preset { index: usize },
    Import { theme: u8, hero: Hero },
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Talent {
    pub name: String,
    pub skill: Skill,
    pub level: u16,
    pub cost: u16,
    pub class: Option<usize>,
    pub prerequisite: Option<usize>,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
pub enum Remedy {
    Heal,
    Antidote,
    Mend,
    Provisions,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Item {
    pub name: String,
    pub effect: Remedy,
    pub strength: u16,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RosterRules {
    pub creation: Creation,
    pub slots: u8,
    pub simultaneous: bool,
    pub companions: bool,
    pub sharing: bool,
    pub imports: bool,
    pub classless: bool,
    pub species: Vec<String>,
    pub backgrounds: Vec<String>,
    pub traits: Vec<String>,
    pub points: u8,
    pub presets: Vec<Hero>,
    pub talents: Vec<Talent>,
    pub items: Vec<Item>,
    pub xp_step: u16,
    pub level_cap: u16,
    pub skill_cap: u16,
    pub uses_per_rank: u16,
    pub chapter_xp: u16,
    pub victory_xp: u16,
    pub supply_loss: u16,
    pub wounds: bool,
    pub transformation: String,
}

impl Default for RosterRules {
    fn default() -> Self {
        Self {
            creation: Creation::Free,
            slots: 1,
            simultaneous: false,
            companions: false,
            sharing: false,
            imports: false,
            classless: false,
            species: vec![],
            backgrounds: vec![],
            traits: vec![],
            points: 0,
            presets: vec![],
            talents: vec![],
            items: vec![],
            xp_step: 10,
            level_cap: 10,
            skill_cap: 5,
            uses_per_rank: 0,
            chapter_xp: 12,
            victory_xp: 10,
            supply_loss: 50,
            wounds: false,
            transformation: "Revenant".into(),
        }
    }
}

fn valid_name(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 48 && !s.chars().any(char::is_control)
}

impl RosterRules {
    pub(super) fn validate(&self, classes: &[String]) -> Outcome {
        let lists = [&self.species, &self.backgrounds, &self.traits];
        if !(1..=8).contains(&self.slots)
            || !valid_name(&self.transformation)
            || self.supply_loss > 100
            || self.points > 6
            || self.xp_step == 0
            || !(1..=30).contains(&self.level_cap)
            || !(1..=10).contains(&self.skill_cap)
            || self.items.len() > 12
            || self
                .items
                .iter()
                .any(|item| !valid_name(&item.name) || !(1..=20).contains(&item.strength))
            || self.presets.len() > 24
            || (self.creation != Creation::Free && self.presets.is_empty())
            || lists
                .iter()
                .any(|list| list.len() > 24 || list.iter().any(|s| !valid_name(s)))
        {
            return Err("Check the character rules, items and presets.");
        }
        for hero in &self.presets {
            self.validate_hero(hero, classes)?;
        }
        if self.talents.len() > 24
            || self.talents.iter().enumerate().any(|(i, t)| {
                !valid_name(&t.name)
                    || t.prerequisite.is_some_and(|parent| parent >= i)
                    || t.class.is_some_and(|c| self.classless || c >= classes.len())
                    || t.level == 0
                    || t.level > self.level_cap
            })
        {
            return Err("Check talent names, levels, classes and earlier prerequisites.");
        }
        Ok(())
    }

    fn validate_hero(&self, hero: &Hero, classes: &[String]) -> Outcome {
        let origin = &hero.origin;
        let valid_class = if self.classless {
            hero.class == "Independent"
        } else {
            classes.contains(&hero.class)
        };
        if !valid_name(&hero.name)
            || !valid_class
            || origin.attributes.iter().any(|&a| a > 3)
            || origin.attributes.iter().map(|&a| u16::from(a)).sum::<u16>() > self.points.into()
            || [&origin.species, &origin.background, &origin.trait_name]
                .into_iter()
                .zip([&self.species, &self.backgrounds, &self.traits])
                .any(|(choice, options)| choice.as_ref().is_some_and(|name| !options.contains(name)))
        {
            return Err("This character does not match this world's choices or attribute budget.");
        }
        Ok(())
    }

    pub(super) fn choose(
        &self,
        name: &str,
        class: usize,
        profile: Option<Profile>,
        assigned: Option<usize>,
        bp: &Blueprint,
    ) -> Outcome<Hero> {
        let preset = |index: usize| self.presets.get(index).cloned().ok_or("Choose an available preset.");
        if let Some(index) = assigned {
            return preset(index);
        }
        if self.creation == Creation::Assigned {
            return Err("The host must assign a character before you enter.");
        }
        let profile = if bp.settings.customize { profile } else { None };
        if let Some(Profile::Preset { index }) = profile {
            return preset(index);
        }
        if self.creation == Creation::Presets {
            return if bp.settings.customize {
                Err("Choose a preset.")
            } else {
                preset(0)
            };
        }
        let hero = match profile {
            Some(Profile::Import { theme, hero }) if self.imports && theme == bp.theme => hero,
            Some(Profile::Import { .. }) => {
                return Err("Character imports require the same setting and host permission.");
            }
            _ => {
                let origin = if let Some(Profile::Custom { origin }) = profile {
                    origin
                } else {
                    Origin::default()
                };
                let class = if self.classless {
                    "Independent".to_string()
                } else {
                    bp.classes
                        .get(if bp.settings.customize { class } else { 0 })
                        .cloned()
                        .ok_or("Choose a class.")?
                };
                Hero {
                    name: name.trim().into(),
                    class,
                    origin,
                }
            }
        };
        self.validate_hero(&hero, &bp.classes)?;
        Ok(hero)
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Build {
    pub origin: Origin,
    pub uses: [u16; 3],
    pub talents: Vec<usize>,
    pub items: Vec<usize>,
    pub wounds: u16,
    pub transformed: bool,
    pub companion: bool,
    pub fallen: bool,
}

impl Actor {
    pub fn level_with(&self, bp: &Blueprint) -> u16 {
        let rules = &bp.roster;
        (self.xp / rules.xp_step).saturating_add(1).min(rules.level_cap)
    }

    pub(super) fn test_skill(&mut self, skill: Skill, bonus: u16, bp: &Blueprint) -> bool {
        let index = skill as usize;
        let trained = self
            .build
            .talents
            .iter()
            .filter(|&&i| bp.roster.talents.get(i).is_some_and(|t| t.skill as usize == index))
            .count() as u16;
        let modifier = (bonus
            + self.level_with(bp)
            + self.journey.skills[index]
            + u16::from(self.build.origin.attributes[index])
            + trained)
            .saturating_sub(self.build.wounds);
        let (passed, summary) = bp.settings.test(modifier);
        self.note(summary);
        let threshold = bp.roster.uses_per_rank;
        if passed && bp.settings.progression && threshold > 0 && self.journey.skills[index] < bp.roster.skill_cap {
            self.build.uses[index] = self.build.uses[index].saturating_add(1);
            if self.build.uses[index] >= threshold {
                self.build.uses[index] = 0;
                self.journey.skills[index] += 1;
                self.note(format!("Improved {skill:?} through practice."));
            }
        }
        passed
    }

    pub(super) fn unlock(&mut self, index: usize, bp: &Blueprint) -> Outcome {
        let talent = bp.roster.talents.get(index).ok_or("Unknown talent.")?;
        if !bp.settings.progression
            || self.level_with(bp) < talent.level
            || self.supplies < talent.cost
            || self.build.talents.contains(&index)
            || talent
                .class
                .is_some_and(|class| bp.classes.get(class) != Some(&self.class))
            || talent.prerequisite.is_some_and(|p| !self.build.talents.contains(&p))
        {
            return Err("Check your class, level, supplies and prerequisites.");
        }
        self.supplies -= talent.cost;
        self.build.talents.push(index);
        self.note(format!("Learned {}.", talent.name));
        Ok(())
    }

    pub(super) fn loot(&mut self, bp: &Blueprint) {
        let count = bp.roster.items.len();
        if count > 0 && self.build.items.len() < 24 {
            let index = rand::rng().random_range(0..count);
            self.build.items.push(index);
            self.note(format!("Packed {}.", bp.roster.items[index].name));
        }
    }

    pub(super) fn consume(&mut self, slot: usize, bp: &Blueprint) -> Outcome {
        let i = self.build.items.get(slot).ok_or("Empty item slot.")?;
        let item = bp.roster.items.get(*i).ok_or("Unknown item.")?;
        match item.effect {
            Remedy::Heal => self.heal(item.strength),
            Remedy::Antidote => self.infected = false,
            Remedy::Mend => self.build.wounds = self.build.wounds.saturating_sub(item.strength),
            Remedy::Provisions => self.supplies = self.supplies.saturating_add(item.strength),
        }
        self.build.items.remove(slot);
        self.note(format!("Used {}.", item.name));
        Ok(())
    }

    pub(super) fn fall(&mut self, bp: &Blueprint) {
        if self.build.fallen {
            return;
        }
        self.build.fallen = true;
        if bp.roster.wounds {
            self.build.wounds = (self.build.wounds + 1).min(5);
            self.note("Injured. Each wound reduces checks by one until treated.");
        }
        match bp.settings.death {
            Death::Respawn | Death::Transform => {
                self.hp = 20;
                self.at = START;
                self.infected = false;
                self.build.fallen = false;
                self.supplies = (u32::from(self.supplies) * u32::from(100 - bp.roster.supply_loss) / 100) as u16;
                if matches!(bp.settings.death, Death::Transform) {
                    self.class = bp.roster.transformation.clone();
                    self.build.transformed = true;
                    self.build.talents.clear();
                    self.note(format!("You awaken at camp as {}.", self.class));
                } else {
                    self.note(format!("You woke at camp with {} supplies.", self.supplies));
                }
            }
            Death::Revive => self.note("Downed. A nearby traveler can revive you."),
            Death::Permanent => self.note("Your journey ends here."),
        }
    }
}
