use super::{Region, START, Tile, WIDTH};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
pub enum Generation {
    #[default]
    Authored,
    OnArrival,
    Layered,
}

impl Region {
    pub(super) fn discover(&mut self, seed: u32) {
        if self.generation == Generation::Authored {
            return;
        }
        let mut state = seed;
        for (index, tile) in self.tiles.iter_mut().enumerate() {
            let x = index % WIDTH;
            let y = index / WIDTH;
            let generated = if x == 0 || x == 15 || y == 0 || y == 11 || x == 8 {
                Tile::Wall
            } else {
                // The builder preview uses the same wrapping sequence for terrain.
                state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                match state {
                    0..=386_547_056 => Tile::Water,
                    386_547_057..=1_374_389_534 => Tile::Grove,
                    _ => Tile::Floor,
                }
            };
            if self.locked.contains(&index) || index == START {
                continue;
            }
            let candidate = match index {
                72 => Tile::Ruin,
                82 => Tile::Guide,
                100 | 134 => Tile::Cache,
                104 => Tile::Gate,
                107 => Tile::Guard,
                110 => Tile::Beacon,
                114 => Tile::Exit,
                _ if (97..=109).contains(&index) => Tile::Floor,
                _ => generated,
            };
            match self.generation {
                Generation::OnArrival => *tile = candidate,
                Generation::Layered if *tile == Tile::Floor && matches!(candidate, Tile::Grove | Tile::Water) => {
                    *tile = candidate
                }
                _ => {}
            }
        }
        self.generation = Generation::Authored;
    }
}
