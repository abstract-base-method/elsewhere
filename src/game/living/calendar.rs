use super::*;
use crate::game::timeline::{Agenda, Due};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Repeat {
    Once,
    Daily,
    Weekly,
    Seasonal,
    Yearly,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Benefit {
    Notice,
    Supply,
    Heal,
    Cure,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CalendarEvent {
    pub day: u16,
    pub hour: u8,
    pub repeat: Repeat,
    pub region: Option<usize>,
    pub message: String,
    pub benefit: Benefit,
    pub amount: u8,
}

impl CalendarEvent {
    pub(super) fn valid(&self, bp: &Blueprint) -> bool {
        (1..=3650).contains(&self.day)
            && self.hour < 24
            && self.region.is_none_or(|i| i < bp.regions.len())
            && !self.message.trim().is_empty()
            && self.message.len() <= 300
            && (1..=20).contains(&self.amount)
    }

    // Resolve only the latest missed occurrence after an absence, keeping catch-up bounded.
    fn due(&self, l: &Living, start: u64, now: u64) -> Option<u64> {
        let first = u64::from(self.day - 1) * DAY + u64::from(self.hour) * HOUR;
        let elapsed = now.checked_sub(first)?;
        let interval = match self.repeat {
            Repeat::Once => None,
            Repeat::Daily => Some(DAY),
            Repeat::Weekly => Some(7 * DAY),
            Repeat::Seasonal => Some(u64::from(l.season_days) * DAY),
            Repeat::Yearly => Some(l.seasons.len() as u64 * u64::from(l.season_days) * DAY),
        };
        let last = interval.map_or(first, |period| now - elapsed % period);
        (last >= start).then_some(last)
    }

    fn apply(&self, a: &mut Actor) {
        a.note(&self.message);
        if a.hp == 0 {
            return;
        }
        match self.benefit {
            Benefit::Notice => {}
            Benefit::Heal => a.heal(u16::from(self.amount)),
            Benefit::Supply => a.supplies = a.supplies.saturating_add(u16::from(self.amount)),
            Benefit::Cure => a.infected = false,
        }
    }
}

impl World {
    pub(in crate::game) fn queue_calendar(&mut self, l: &Living, agenda: &mut Agenda) {
        if l.calendar.is_empty() {
            return;
        }
        let start = self
            .ecology
            .calendar_from
            .unwrap_or_else(|| u64::from(l.start_hour) * HOUR);
        if start > self.time {
            return;
        }
        for (index, event) in l.calendar.iter().enumerate() {
            if let Some(at) = event.due(l, start, self.time) {
                agenda.push(at, Due::Calendar(index));
            }
        }
        self.ecology.calendar_from = Some(self.time.saturating_add(1));
    }

    pub(in crate::game) fn apply_calendar(&mut self, event: &CalendarEvent) {
        if event.region.is_none() {
            self.ecology.public_event = Some(event.message.clone());
        }
        for a in self
            .actors
            .values_mut()
            .filter(|a| event.region.is_none_or(|region| region == a.region))
        {
            event.apply(a);
        }
    }
}
