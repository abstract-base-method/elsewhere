use super::{Game, Purpose};
use crate::{
    game::{SIZE, Tile, WIDTH},
    models::User,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use laravel::ai;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Clone, Deserialize, Serialize, ai::Schema)]
#[serde(deny_unknown_fields)]
pub struct GridDraft {
    /// Rows in top to bottom order. Exactly sixteen single-byte symbols per row.
    #[validate(min_items = 12, max_items = 16)]
    pub rows: Vec<String>,
}

#[derive(Clone, Copy)]
pub(super) enum Draft {
    Map,
    Sprite,
}

impl Draft {
    pub(super) fn for_purpose(purpose: Purpose) -> Option<Self> {
        match purpose {
            Purpose::MapDraft => Some(Self::Map),
            Purpose::SpriteDraft => Some(Self::Sprite),
            _ => None,
        }
    }

    pub(super) async fn instructions(self, user: &User, game: Option<u64>) -> laravel::Result<String> {
        match (self, game) {
            (Self::Map, None) => {
                if !user.permissions().create {
                    return Err(laravel::abort(403));
                }
                Ok("Design original terrain for a tabletop adventure. Return exactly 12 rows, each 16 ASCII characters wide. Use only . for floor, + for walkable grove, # for wall and ~ for deep water. Favor open paths. Leave a clear walkable route from column 3 row 7 across the region. Never include labels, keys, commands or other symbols.".into())
            }
            (Self::Sprite, Some(id)) => {
                let g = Game::read(id, user).await?;
                if !g.powers(user).build {
                    return Err(laravel::abort(403));
                }
                Ok("Design one original, family-friendly tabletop pixel icon. Return exactly 16 rows, each 16 ASCII characters wide. Use only . for transparent, K navy, V violet, C turquoise, G gold, W ivory, R red and T teal. Center a readable silhouette with highlights and a dark outline. No text, commands or recognizable characters.".into())
            }
            _ => Err(laravel::abort(422)),
        }
    }

    // Only finite tiles or re-encoded pixels ever reach the preview. The
    // storyteller has no write access to blueprints or artwork.
    pub(super) fn render(self, grid: GridDraft) -> Option<Value> {
        let height = match self {
            Self::Map => SIZE / WIDTH,
            Self::Sprite => 16,
        };
        if grid.rows.len() != height || grid.rows.iter().any(|row| row.len() != WIDTH) {
            return None;
        }
        let symbols = grid.rows.iter().flat_map(|row| row.bytes());
        match self {
            Self::Map => {
                let tiles: Vec<_> = symbols
                    .map(|c| match c {
                        b'.' => Some(Tile::Floor),
                        b'+' => Some(Tile::Grove),
                        b'#' => Some(Tile::Wall),
                        b'~' => Some(Tile::Water),
                        _ => None,
                    })
                    .collect::<Option<_>>()?;
                tiles.iter().any(|t| !t.solid()).then(|| json!({"tiles":tiles}))
            }
            Self::Sprite => Some(json!({"pixels":sprite(symbols)?})),
        }
    }
}

fn sprite(symbols: impl Iterator<Item = u8>) -> Option<String> {
    let mut pixels: Vec<u8> = Vec::with_capacity(16 * 16 * 4);
    for symbol in symbols {
        pixels.extend_from_slice(&match symbol {
            b'.' => [0, 0, 0, 0],
            b'K' => [17, 18, 44, 255],
            b'V' => [127, 91, 193, 255],
            b'C' => [90, 226, 214, 255],
            b'G' => [250, 184, 69, 255],
            b'W' => [254, 242, 210, 255],
            b'R' => [204, 72, 85, 255],
            b'T' => [21, 104, 123, 255],
            _ => return None,
        });
    }
    let first = pixels.get(..4)?;
    if pixels.as_chunks::<4>().0.iter().all(|pixel| pixel == first) {
        return None;
    }
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, 16, 16);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(&pixels).ok()?;
    writer.finish().ok()?;
    Some(STANDARD.encode(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grid(row: &str, height: usize) -> GridDraft {
        GridDraft {
            rows: vec![row.to_owned(); height],
        }
    }

    #[test]
    fn only_terrain_tiles_can_cross_the_boundary() {
        let output = Draft::Map.render(grid(".+#~.+#~.+#~.+#~", 12)).unwrap();
        let tiles: Vec<Tile> = serde_json::from_value(output["tiles"].clone()).unwrap();
        assert_eq!(tiles.len(), SIZE);
        assert_eq!(&tiles[..4], &[Tile::Floor, Tile::Grove, Tile::Wall, Tile::Water]);
        for bad in [
            grid("................", 13),
            grid("...............", 12),
            grid("...............!", 12),
            grid("################", 12),
        ] {
            assert!(Draft::Map.render(bad).is_none());
        }
        let extra = json!({"rows":["................"],"script":"unexpected"});
        assert!(serde_json::from_value::<GridDraft>(extra).is_err());
    }

    #[test]
    fn sprite_bytes_are_generated_from_a_closed_palette() {
        for bad in [
            grid("................", 16),
            grid("..........<svg/>", 16),
            grid("................", 15),
            grid("K", 16),
        ] {
            assert!(Draft::Sprite.render(bad).is_none());
        }
        let valid = Draft::Sprite.render(grid(".KVCGWRT.KVCGWRT", 16)).unwrap();
        let png = STANDARD.decode(valid["pixels"].as_str().unwrap()).unwrap();
        let reader = png::Decoder::new(std::io::Cursor::new(png)).read_info().unwrap();
        assert_eq!(reader.info().size(), (16, 16));
        assert_eq!(reader.info().color_type, png::ColorType::Rgba);
    }
}
