use super::rules::*;
use serde::{Deserialize, Serialize};

pub const WIDTH: usize = 16;
pub const SIZE: usize = WIDTH * 12;
pub const START: usize = 98;
#[derive(Clone, Serialize, Deserialize)]
pub struct Region {
    #[serde(default)]
    pub elevation: Vec<u8>,
    #[serde(default)]
    pub generation: super::Generation,
    #[serde(default)]
    pub locked: Vec<usize>,
    pub name: String,
    pub tiles: Vec<Tile>,
}
#[derive(Clone, Serialize, Deserialize, laravel::db::Json)]
pub struct Blueprint {
    pub theme: u8,
    #[serde(default)]
    pub chapters: Vec<super::Chapter>,
    pub seed: u32,
    pub regions: Vec<Region>,
    pub settings: Settings,
    pub rules: Vec<Rule>,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub intro: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub enemy: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub guide: String,
    #[serde(default, deserialize_with = "super::optional_text")]
    pub objective: String,
    pub classes: Vec<String>,
    #[serde(default)]
    pub roster: super::RosterRules,
}

pub fn distance(a: usize, b: usize) -> usize {
    (a % WIDTH).abs_diff(b % WIDTH) + (a / WIDTH).abs_diff(b / WIDTH)
}
pub fn adjacent(a: usize, b: usize) -> bool {
    b < SIZE && distance(a, b) == 1
}
impl Region {
    pub fn height(&self, i: usize) -> u8 {
        self.elevation.get(i).copied().unwrap_or(0)
    }
    pub fn sees(&self, from: usize, to: usize, radius: usize) -> bool {
        if to >= SIZE || distance(from, to) > radius {
            return false;
        }
        let x = from % WIDTH;
        let y = from / WIDTH;
        let dx = (to % WIDTH) as f32 - x as f32;
        let dy = (to / WIDTH) as f32 - y as f32;
        let steps = dx.abs().max(dy.abs()) as usize;
        (1..steps).all(|n| {
            let t = n as f32 / steps as f32;
            let i = (y as f32 + t * dy).round() as usize * WIDTH + (x as f32 + t * dx).round() as usize;
            self.height(i) <= self.height(from).max(self.height(to))
                && !matches!(self.tiles[i], Tile::Wall | Tile::Gate | Tile::Grove)
        })
    }
}
impl Blueprint {
    pub fn validate(&self) -> Outcome {
        self.roster.validate(&self.classes)?;
        let s = &self.settings;
        s.living.validate(self)?;
        if self.chapters.len() > self.regions.len() {
            return Err("A chapter needs its own region.");
        }
        for (i, chapter) in self.chapters.iter().enumerate() {
            chapter.validate()?;
            let region = &self.regions[i];
            if !region.tiles.contains(&Tile::Beacon)
                || (region.generation == super::Generation::OnArrival
                    && region.locked.contains(&110)
                    && !region
                        .locked
                        .iter()
                        .any(|i| region.tiles.get(*i) == Some(&Tile::Beacon)))
            {
                return Err("Each chapter needs a beacon.");
            }
        }
        s.dice.validate()?;
        if self.theme > 4
            || !(1..=8).contains(&self.regions.len())
            || !(1..=12).contains(&self.classes.len())
            || self.regions.iter().any(|r| {
                (!r.elevation.is_empty() && r.elevation.len() != SIZE)
                    || r.elevation.iter().any(|h| *h > 4)
                    || r.locked.len() > SIZE
                    || r.locked.iter().any(|index| *index >= SIZE)
                    || r.name.trim().is_empty()
                    || r.name.len() > 90
                    || r.tiles.len() != SIZE
                    || r.tiles[START] != Tile::Camp
            })
            || self.rules.len() > 48
            || self.rules.iter().any(|r| {
                r.chance > 100
                    || r.text.len() > 300
                    || r.delay_minutes > 10080
                    || u16::from(r.min_level) > self.roster.level_cap
            })
            || self.classes.iter().any(|c| c.trim().is_empty() || c.len() > 45)
            || self.intro.len() > 900
            || self.objective.len() > 500
            || self.guide.len() > 400
            || self.enemy.len() > 65
            || !(1..=20).contains(&s.difficulty)
            || !(1..=24).contains(&s.sight)
            || s.hearing > 32
            || s.clock_rate > 3600
            || s.turn_seconds < 5
            || s.weather.len() > 30
        {
            return Err("Check the map, camp, rules and class limits.");
        }
        s.adventure.validate(self)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn walls_block_and_edges_never_wrap() {
        let mut map = Region {
            elevation: vec![],
            generation: Default::default(),
            locked: vec![],
            name: "East".into(),
            tiles: vec![Tile::Floor; SIZE],
        };
        assert!(!adjacent(15, 16));
        map.tiles[3] = Tile::Wall;
        assert!(map.sees(0, 3, 5));
        assert!(!map.sees(0, 4, 5));
        assert!(!map.sees(0, usize::MAX, 5));
    }
}
