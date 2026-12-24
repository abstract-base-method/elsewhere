use super::*;
use crate::game::timeline::{Agenda, Due};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Letter {
    arrival: u64,
    body: String,
}

impl World {
    pub(in crate::game) fn speak(
        &mut self,
        id: Id,
        bp: &Blueprint,
        channel: Channel,
        text: String,
        now: u64,
    ) -> Outcome {
        let s = &bp.settings;
        let l = &s.living;
        let sender = &self.actors[&id];
        if text.trim().is_empty() || text.len() > 500 {
            return Err("Use 1–500 characters.");
        }
        let permitted = match channel {
            Channel::Global => s.allow_global,
            Channel::OutOfCharacter => l.ooc,
            Channel::Radio => l.radio && sender.personal.frequency != 0,
            Channel::Telepathy => l.telepathy && sender.party.is_some(),
            Channel::Letter(_) => l.letters,
            Channel::Party => l.allow_party && sender.party.is_some(),
            Channel::Direct(_) => l.allow_direct,
            Channel::Local | Channel::Shout | Channel::Whisper => l.allow_local,
        };
        if !permitted {
            return Err("This channel is unavailable.");
        }
        let party = sender.party;
        let region = sender.region;
        let pos = sender.at;
        let frequency = sender.personal.frequency;
        let name = sender.name.clone();
        let speech = matches!(
            channel,
            Channel::Local | Channel::Shout | Channel::Whisper | Channel::Radio | Channel::Letter(_)
        );
        let language = sender.personal.language;
        let tongue = l.languages.get(language).filter(|_| speech);
        let label = match channel {
            Channel::Letter(_) => "Letter".to_owned(),
            Channel::Direct(_) => "Direct".to_owned(),
            Channel::Radio => format!("Radio {frequency}"),
            Channel::OutOfCharacter => "OOC".to_owned(),
            _ => format!("{channel:?}"),
        };
        let line = format!("[{label}] {name} · {text}");
        let garbled = tongue.map(|t| format!("[{label}] {name} · Unfamiliar language ({t})"));
        if let Channel::Letter(target) | Channel::Direct(target) = channel {
            let ally = party.is_some() && self.actors.get(&target).is_some_and(|b| b.party == party);
            if !(self.can_identify(id, target, bp, now)
                || (matches!(channel, Channel::Letter(_)) && target != id && ally))
            {
                return Err("Choose a visible traveler or address a party member by letter.");
            }
        }
        let radius = s.hearing as usize;
        let shout = if l.shout == 0 { radius * 2 } else { usize::from(l.shout) };
        for (&uid, b) in &mut self.actors {
            if self.roster.blocked.contains(&uid) {
                continue;
            }
            if uid == id {
                b.ready = now + 700;
                b.note(&line);
                continue;
            }
            let near = b.region == region;
            let receive = match channel {
                Channel::Global | Channel::OutOfCharacter => true,
                Channel::Party | Channel::Telepathy => party == b.party,
                Channel::Radio => frequency == b.personal.frequency,
                Channel::Direct(target) | Channel::Letter(target) => target == uid,
                Channel::Whisper => near && distance(b.at, pos) <= usize::from(l.whisper),
                Channel::Local => near && distance(b.at, pos) <= radius,
                Channel::Shout => near && distance(b.at, pos) <= shout,
            };
            if !receive {
                continue;
            }
            let message = garbled
                .as_ref()
                .filter(|_| !b.personal.learned.contains(&language))
                .unwrap_or(&line);
            if matches!(channel, Channel::Letter(_)) {
                if b.personal.mail.len() >= 12 {
                    return Err("Recipient cannot accept more letters.");
                }
                b.personal.mail.push(Letter {
                    arrival: self.time + u64::from(l.letter_minutes) * MINUTE,
                    body: message.clone(),
                });
            } else {
                b.note(message);
            }
        }
        Ok(())
    }

    pub(in crate::game) fn queue_letters(&mut self, agenda: &mut Agenda) {
        for (&id, a) in self.actors.iter_mut().filter(|(_, a)| !a.personal.mail.is_empty()) {
            a.personal.mail.retain_mut(|letter| {
                if letter.arrival > self.time {
                    return true;
                }
                agenda.push(letter.arrival, Due::Letter(id, std::mem::take(&mut letter.body)));
                false
            });
        }
    }
}
