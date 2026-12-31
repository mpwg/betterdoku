// SPDX-License-Identifier: AGPL-3.0-or-later

use super::Game;

// Indexed by technique ID. Variants spanning multiple boxes have their own IDs.
const WEIGHTS: [f32; 31] = [
    0.0, 0.02, 0.1, 0.1, 0.1, 0.2, 0.2, 0.225, 0.2, 0.225, 0.3, 0.3, 0.3, 0.3, 0.325, 0.325, 0.4,
    0.4, 0.425, 0.425, 0.425, 0.425, 0.5, 0.4, 0.35, 0.525, 0.5, 0.5, 0.275, 0.475, 0.55,
];

impl Game {
    pub(super) fn entry_value(&self) -> u16 {
        let interval = if self.daily { 5 } else { 6 };
        1000u32.saturating_sub(self.seconds / interval) as u16
    }

    /// Rebuild the score of a restored round using its complete solution path.
    pub fn regrade(&mut self, techniques: Vec<u8>) {
        self.techniques = techniques;
        self.score = self.total();
    }

    /// Compute the puzzle's factor independently of the player's moves.
    pub fn multiplier(&self) -> f32 {
        let mut counts = [0u32; WEIGHTS.len()];
        for &id in &self.techniques {
            if let Some(count) = counts.get_mut(usize::from(id)) {
                *count += 1;
            }
        }
        // The products and the addition of 1 use single precision. Widen only
        // for summation and decimal rounding, since this affects half steps.
        let sum: f64 = WEIGHTS
            .into_iter()
            .zip(counts)
            .map(|(weight, count)| f64::from(weight * count as f32))
            .sum();
        let factor = f64::from(1.0_f32 + sum as f32);
        ((factor * 10.0).round_ties_even() / 10.0) as f32
    }

    pub(super) fn total(&self) -> i32 {
        let (hint, recovery, bonus) = if self.daily {
            (10000, 10000, 10000)
        } else {
            (1000, 5000, 5000)
        };
        let mut base = self.points.iter().copied().map(i64::from).sum::<i64>()
            - i64::from(self.hints) * hint
            - i64::from(self.recovered) * recovery;
        if self.status == "won" && self.mode == "arcade" {
            base += i64::from(self.hearts / 4) * bonus;
        }
        let factor = self.multiplier();
        let weighted = if base < 0 {
            base as f32 / factor
        } else {
            base as f32 * factor
        };
        weighted.round_ties_even() as i32
    }
}
