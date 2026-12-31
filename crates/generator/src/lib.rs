// SPDX-License-Identifier: AGPL-3.0-or-later
//! Offline puzzle production. Identical seeds take the same path on Wasm and native.
use solver::{Grid, count_solutions, solve};

pub fn parse(input: &str) -> Option<Grid> {
    let mut grid = [0; 81];
    if input.len() != 81 {
        return None;
    }
    for (out, ch) in grid.iter_mut().zip(input.bytes()) {
        *out = match ch {
            b'.' => 0,
            b'0'..=b'9' => ch - b'0',
            _ => return None,
        };
    }
    Some(grid)
}
pub fn encode(grid: &Grid) -> String {
    grid.iter().map(|n| (n + b'0') as char).collect()
}

struct Random(u64);
impl Random {
    fn shuffle<T>(&mut self, values: &mut [T]) {
        for end in (1..values.len()).rev() {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            let index = ((self.0 >> 32) as usize) % (end + 1);
            values.swap(index, end)
        }
    }
}

/// The requested level changes the clue removal target, never the final rating.
pub fn carve(seed: u32, level: u8) -> Grid {
    let mut rng = Random(u64::from(seed));
    let mut seed_grid = [0; 81];
    let mut numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    for start in [0, 30, 60] {
        rng.shuffle(&mut numbers);
        for (i, &n) in numbers.iter().enumerate() {
            seed_grid[start + 9 * (i / 3) + i % 3] = n;
        }
    }
    let mut puzzle =
        solve(&seed_grid).unwrap_or_else(|| solve(&[0; 81]).expect("empty grid is solvable"));
    let mut order = std::array::from_fn::<_, 81, _>(|i| i);
    rng.shuffle(&mut order);
    let mut left = 81;
    let target = match level {
        0 => 38,
        1 => 29,
        _ => 23,
    };
    for i in order {
        let old = puzzle[i];
        puzzle[i] = 0;
        if count_solutions(&puzzle) == 1 {
            left -= 1;
            if left <= target {
                break;
            }
        } else {
            puzzle[i] = old;
        }
    }
    puzzle
}
