//! Server-resolved checks. A player's practice rolls never affect authored rules.
use super::{Check, Outcome, Settings};
use rand::Rng;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct DiceGroup {
    pub count: u8,
    pub faces: u16,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub struct DiceRules {
    pub groups: Vec<DiceGroup>,
    pub modifier: i16,
    pub threshold: Option<u16>,
    pub critical_success: Option<u16>,
    pub critical_failure: Option<u16>,
    pub hide_numbers: bool,
}

impl Default for DiceRules {
    fn default() -> Self {
        Self {
            groups: vec![DiceGroup { count: 2, faces: 6 }, DiceGroup { count: 1, faces: 8 }],
            modifier: 0,
            threshold: None,
            critical_success: None,
            critical_failure: None,
            hide_numbers: false,
        }
    }
}

impl DiceRules {
    pub(super) fn validate(&self) -> Outcome {
        if self.groups.is_empty()
            || self.groups.len() > 6
            || self
                .groups
                .iter()
                .any(|g| g.count == 0 || !(2..=1000).contains(&g.faces))
            || self.groups.iter().map(|g| u16::from(g.count)).sum::<u16>() > 20
        {
            return Err("Choose up to six groups totaling 1–20 dice with 2–1000 faces.");
        }
        if !(-1000..=1000).contains(&self.modifier)
            || [self.threshold, self.critical_success, self.critical_failure]
                .into_iter()
                .flatten()
                .any(|n| n > 20000)
        {
            return Err("Use a modifier from −1000 to 1000 and thresholds from 0 to 20000.");
        }
        if let (Some(low), Some(high)) = (self.critical_failure, self.critical_success)
            && low >= high
        {
            return Err("Critical failure must be below critical success.");
        }
        Ok(())
    }

    pub(super) fn check(&self, check: Check, bonus: u16, difficulty: u8) -> (bool, String) {
        let mut rng = rand::rng();
        self.evaluate(check, bonus, difficulty, |faces| rng.random_range(1..=faces))
    }

    fn evaluate(&self, check: Check, bonus: u16, difficulty: u8, mut draw: impl FnMut(u16) -> u16) -> (bool, String) {
        let mut results = Vec::new();
        let mut roll = |faces| {
            let value = draw(faces);
            results.push(value);
            value
        };
        let mut target = u16::from(difficulty);
        let mut adjustment = i32::from(bonus) + i32::from(self.modifier);
        let natural = match check {
            Check::D20 => roll(20),
            Check::Advantage => roll(20).max(roll(20)),
            Check::Disadvantage => roll(20).min(roll(20)),
            Check::Opposed => {
                let value = roll(20);
                target = roll(20);
                value
            }
            Check::Percentile => {
                adjustment += i32::from(bonus) * 4;
                target *= 5;
                roll(100)
            }
            Check::Pool => {
                adjustment = i32::from(self.modifier);
                target = target.div_ceil(4);
                (0..5 + bonus.min(20)).filter(|_| roll(6) >= 4).count() as u16
            }
            Check::Exploding => {
                let mut score = 0;
                for _ in 0..20 {
                    let next = roll(20);
                    score += next;
                    if next != 20 {
                        break;
                    }
                }
                score
            }
            Check::Combined => self
                .groups
                .iter()
                .map(|group| (0..group.count).map(|_| roll(group.faces)).sum::<u16>())
                .sum::<u16>(),
        };
        if !matches!(check, Check::Opposed) {
            target = self.threshold.unwrap_or(target);
        }
        let total = i32::from(natural) + adjustment;
        let (passed, outcome) = if self.critical_success.is_some_and(|high| natural >= high) {
            (true, "Critical success")
        } else if self.critical_failure.is_some_and(|low| natural <= low) {
            (false, "Critical failure")
        } else if total >= i32::from(target) {
            (true, "Success")
        } else {
            (false, "Failure")
        };
        if self.hide_numbers {
            return (passed, outcome.to_owned());
        }
        let name = if matches!(check, Check::Combined) {
            self.groups
                .iter()
                .map(|g| format!("{}d{}", g.count, g.faces))
                .collect::<Vec<_>>()
                .join(" + ")
        } else {
            format!("{check:?}")
        };
        (
            passed,
            format!("{name} · {results:?} · {natural} {adjustment:+} = {total} vs {target} · {outcome}"),
        )
    }
}

impl Settings {
    pub fn test(&self, bonus: u16) -> (bool, String) {
        self.dice.check(self.check, bonus, self.difficulty)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn critical_ranges_use_the_natural_result_before_modifiers() {
        let rules = DiceRules {
            critical_failure: Some(1),
            critical_success: Some(19),
            threshold: Some(100),
            hide_numbers: true,
            ..Default::default()
        };
        assert_eq!(
            rules.evaluate(Check::Advantage, 0, 10, |_| 19),
            (true, "Critical success".to_owned())
        );
        assert_eq!(
            rules.evaluate(Check::D20, 120, 10, |_| 1),
            (false, "Critical failure".to_owned())
        );
        assert_eq!(rules.evaluate(Check::D20, 0, 10, |_| 18), (false, "Failure".to_owned()));
    }

    #[test]
    fn mixed_groups_and_special_modes_use_their_own_scales() {
        let rules = DiceRules {
            modifier: -2,
            threshold: Some(18),
            ..Default::default()
        };
        let (pass, summary) = rules.evaluate(Check::Combined, 0, 10, |faces| faces);
        assert!(pass && summary.contains("2d6 + 1d8") && summary.contains("18 vs 18"));
        assert!(!rules.evaluate(Check::Combined, 0, 10, |faces| faces - 1).0);
        let mut sequence = [17, 12].into_iter();
        assert!(rules.evaluate(Check::Opposed, 0, 10, |_| sequence.next().unwrap()).0);
        let mut explosions = 0;
        rules.evaluate(Check::Exploding, 0, 10, |_| {
            explosions += 1;
            20
        });
        assert_eq!(explosions, 20);
    }

    #[test]
    fn malformed_or_excessive_formulas_are_rejected() {
        let mut rules = DiceRules::default();
        rules.groups[0].count = 20;
        assert!(rules.validate().is_err());
        rules.groups[0] = DiceGroup { count: 1, faces: 0 };
        assert!(rules.validate().is_err());
        rules.groups.clear();
        assert!(rules.validate().is_err());
        let overlap = DiceRules {
            critical_failure: Some(8),
            critical_success: Some(8),
            ..Default::default()
        };
        assert!(overlap.validate().is_err());
    }
}
