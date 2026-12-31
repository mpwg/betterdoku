// SPDX-License-Identifier: AGPL-3.0-or-later

use super::Game;

// Exact nearest-integer rounding keeps a half point reproducible across
// platforms, including for negative penalties.
fn rounded(numerator: i64, denominator: i64) -> i64 {
    let q = numerator / denominator;
    let twice_remainder = (numerator % denominator).abs() * 2;
    if twice_remainder > denominator || (twice_remainder == denominator && q % 2 != 0) {
        q + numerator.signum()
    } else {
        q
    }
}

impl Game {
    pub(super) fn entry_value(&self) -> u16 {
        let interval = if self.daily { 5 } else { 6 };
        1000u32.saturating_sub(self.seconds / interval) as u16
    }

    fn factor_tenths(&self) -> i64 {
        let advanced = (2..=30)
            .filter(|tech| self.techniques.contains(tech))
            .count() as i64;
        rounded(20 + 5 * i64::from(self.level) + advanced, 2)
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
        let factor = self.factor_tenths();
        let weighted = if base < 0 {
            rounded(base * 10, factor)
        } else {
            rounded(base * factor, 10)
        };
        weighted.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_halves_choose_even_for_positive_and_negative_totals() {
        for (n, want) in [(25, 2), (35, 4), (36, 4), (-25, -2), (-35, -4), (-36, -4)] {
            assert_eq!(rounded(n, 10), want, "{n}/10");
        }
    }
}
