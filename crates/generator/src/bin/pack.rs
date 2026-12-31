// SPDX-License-Identifier: AGPL-3.0-or-later
use generator::generate;
use std::{collections::BTreeSet, env, fs};
fn main() {
    let path = env::args().nth(1).expect("Pass the output file");
    let mut counts = [0; 5];
    let mut seen = BTreeSet::new();
    let mut pack = Vec::new();
    const PER_LEVEL: usize = 64;
    for seed in 201053..301053 {
        let desired = counts.iter().position(|&n| n < PER_LEVEL).unwrap() as u8;
        if let Some(puzzle) = generate(seed, desired) {
            let n = &mut counts[puzzle.level as usize];
            if *n < PER_LEVEL && seen.insert(puzzle.puzzle.clone()) {
                *n += 1;
                pack.push(puzzle);
                if *n == PER_LEVEL {
                    eprintln!("Seed {seed}: {counts:?}");
                }
            }
            if counts == [PER_LEVEL; 5] {
                break;
            }
        }
    }
    assert_eq!(counts, [PER_LEVEL; 5]);
    pack.sort_by_key(|p| p.level);
    fs::write(path, serde_json::to_string(&pack).unwrap() + "\n").unwrap();
}
