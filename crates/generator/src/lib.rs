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
#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Puzzle {
    pub puzzle: String,
    pub level: u8,
    /// One technique ID per deduction in solution order, including repeats.
    pub techniques: Vec<u8>,
}
/// Rate by the weakest toolbox that can finish a human-readable path.
/// Solution search only checks deductions, never supplies the path.
pub fn rate(givens: &Grid) -> Option<Puzzle> {
    if !givens.contains(&0) || count_solutions(givens) != 1 {
        return None;
    }
    let solution = solve(givens)?;
    let mut grid = *givens;
    let mut masks = solver::candidates(givens);
    let mut techniques = Vec::new();
    let mut level = 0;
    while grid != solution {
        let Some(step) = solver::next_step_with_givens(givens, &grid, &masks, level) else {
            if level >= 4 {
                return None;
            }
            level += 1;
            continue;
        };
        techniques.push(step.tech);
        let mut changed = false;
        if let Some((cell, digit)) = step.place {
            if digit != solution[cell] || grid[cell] != 0 {
                return None;
            }
            grid[cell] = digit;
            for (prev, next) in masks.iter_mut().zip(solver::candidates(&grid)) {
                *prev &= next;
            }
            changed = true;
        }
        for (cell, digit) in step.remove {
            if digit == solution[cell] {
                return None;
            }
            let bit = 1 << (digit - 1);
            changed |= masks[cell] & bit != 0;
            masks[cell] &= !bit;
        }
        if !changed {
            return None;
        }
    }
    Some(Puzzle {
        puzzle: encode(givens),
        level,
        techniques,
    })
}

pub fn generate(seed: u32, level: u8) -> Option<Puzzle> {
    rate(&carve(seed, level))
}
