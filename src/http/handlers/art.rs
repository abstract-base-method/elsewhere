use super::games::Game;
use crate::{access, models::User};
use base64::{Engine, engine::general_purpose::STANDARD};
use laravel::{auth::Authenticated, db, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::Cursor;
const SLOTS: [&str; 14] = [
    "Wall", "Floor", "Water", "Camp", "Gate", "Guard", "Cache", "Guide", "Grove", "Beacon", "Exit", "Ruin", "Hero",
    "Friend",
];
const LIMIT: usize = 150_000;

// Store only decoded pixel content. Never serve upload metadata or source bytes.
fn clean(encoded: &str) -> Option<String> {
    if encoded.len() > LIMIT {
        return None;
    }
    let input = STANDARD.decode(encoded).ok()?;
    let decoder = png::Decoder::new_with_limits(Cursor::new(input), png::Limits { bytes: 1_048_576 });
    let mut reader = decoder.read_info().ok()?;
    let info = reader.info();
    if info.width > 192 || info.height > 192 || info.animation_control.is_some() {
        return None;
    }
    let mut data = vec![0; reader.output_buffer_size()?];
    let frame = reader.next_frame(&mut data).ok()?;
    if !matches!(frame.color_type, png::ColorType::Rgb | png::ColorType::Rgba)
        || frame.bit_depth != png::BitDepth::Eight
    {
        return None;
    }
    let mut output = Vec::new();
    let mut encoder = png::Encoder::new(&mut output, frame.width, frame.height);
    encoder.set_color(frame.color_type);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(&data[..frame.buffer_size()]).ok()?;
    writer.finish().ok()?;
    let data = STANDARD.encode(output);
    (data.len() <= LIMIT).then_some(data)
}
#[derive(Serialize, Deserialize, db::FromRow)]
struct Art {
    id: u64,
    slot: String,
    tag: String,
    pixels: String,
    shared: bool,
}
pub async fn index(user: Authenticated<User>, Params(id): Params<u64>) -> laravel::Result<Json<Value>> {
    let game = Game::read(id, &user).await?;
    if !game.allows() && !game.manages(&user) {
        return Err(laravel::abort(404));
    }
    let active = db::query!(
        "SELECT DISTINCT ON(slot) id,slot,tag,pixels,game IS NULL AS shared FROM artwork
 WHERE game IS NULL OR game={id} ORDER BY slot,game NULLS LAST,id DESC"
    )
    .select_as::<Art>()
    .await?;
    let versions = if game.powers(&user).build {
        db::query!("SELECT id,slot,tag,pixels,game IS NULL AS shared FROM artwork WHERE game IS NULL OR game={id} ORDER BY id DESC LIMIT 30").select_as::<Art>().await?
    } else {
        vec![]
    };
    Ok(Json(json!({"active":active,"versions":versions})))
}
#[laravel::input]
#[validate(authenticated)]
pub struct Upload {
    pack: Value,
    shared: bool,
}
#[derive(Deserialize)]
struct Item {
    slot: String,
    tag: String,
    pixels: String,
}
pub async fn store(
    user: Authenticated<User>,
    Params(id): Params<u64>,
    Valid(form): Valid<Upload>,
) -> laravel::Result<Json<bool>> {
    let items: Vec<Item> = super::games::decode(form.pack)?;
    if items.is_empty() || items.len() > SLOTS.len() {
        return Err(laravel::abort(422));
    }
    if form.shared && !user.permissions().share_art {
        return Err(laravel::abort(403));
    }
    let author = user.id;
    let scope = (!form.shared).then_some(id);
    db::transaction(async |_| {
        let g = Game::lock(id, &user).await?;
        if !g.powers(&user).build {
            return Err(laravel::abort(403));
        }
        user.lock_resources().await?;
        if scope.is_none() {
            db::query!("LOCK TABLE artwork IN SHARE ROW EXCLUSIVE MODE")
                .statement()
                .await?;
        }
        let mut remaining = if let Some(limit) = user.overrides.storage_bytes {
            let bytes =
                db::query!("SELECT COALESCE(sum(octet_length(pixels)),0)::bigint FROM artwork WHERE author={author}")
                    .scalar::<i64>()
                    .await?
                    .unwrap_or_default();
            i64::from(limit) - bytes
        } else {
            i64::MAX
        };
        let mut used = db::query!(
            "SELECT COALESCE(SUM(octet_length(pixels)),0) FROM artwork WHERE game IS NOT DISTINCT FROM {scope}"
        )
        .scalar::<i64>()
        .await?
        .unwrap_or(0);
        let quota = laravel::config().section::<crate::config::services::Artwork>().quota;
        for item in &items {
            let slot = &item.slot;
            let tag = &item.tag;
            if !SLOTS.contains(&slot.as_str()) || tag.len() > 60 {
                return Err(laravel::abort(422));
            }
            let pixels =
                clean(&item.pixels).ok_or_else(|| laravel::abort_with(422, "Choose a small RGB or RGBA image."))?;
            used += pixels.len() as i64;
            remaining -= pixels.len() as i64;
            if used > quota || remaining < 0 {
                return Err(laravel::abort_with(422, "Storage quota reached."));
            }
            db::query!(
                "INSERT INTO artwork(game,author,slot,tag,pixels) VALUES({scope},{author},{slot},{tag},{pixels})"
            )
            .insert()
            .await?;
            access::record(
                Some(author),
                if form.shared { "server artwork" } else { "world artwork" },
                format!("{id}/{slot}"),
            )
            .await?;
        }
        Ok(Json(true))
    })
    .await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_text_and_oversized_images() {
        assert!(clean(&STANDARD.encode("<svg/>")).is_none());
        assert!(clean(&"x".repeat(LIMIT + 1)).is_none());
    }
}
