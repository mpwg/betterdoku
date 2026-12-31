// SPDX-License-Identifier: AGPL-3.0-or-later
use generator::*;
use solver::count_solutions;
#[test]
fn reproducible_unique_puzzles_are_nontrivial_and_distinct() {
    let a = carve(971, 0);
    assert_eq!(a, carve(971, 0));
    assert_ne!(a, carve(972, 0));
    assert_eq!(count_solutions(&a), 1);
    assert!(a.iter().filter(|v| **v == 0).count() >= 33);
    for seed in 0..15 {
        let hard = carve(seed, 4);
        assert_eq!(count_solutions(&hard), 1);
        assert!(hard.iter().filter(|v| **v != 0).count() <= 32);
    }
}
#[test]
fn validate_custom_inputs() {
    let sample =
        "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
    let grid = parse(sample).unwrap();
    assert_eq!(encode(&grid), sample);
    assert_eq!(parse(&sample.replace('0', ".")), Some(grid));
    assert_eq!(parse("123"), None);
    assert_eq!(parse(&"x".repeat(81)), None);
}
#[test]
fn classification_tracks_actual_techniques_and_rejects_bad_inputs() {
    let grid =
        parse("530070000600195000098000060800060003400803001700020006060000280000419005000080079")
            .unwrap();
    let result = rate(&grid).expect("entirely solvable by singles");
    assert_eq!(result.level, 0);
    assert_eq!(result.techniques, vec![0; 51]);
    assert!(rate(&[0; 81]).is_none());
    assert!(rate(&[7; 81]).is_none());
    assert!(rate(&solver::solve(&grid).unwrap()).is_none());
}
#[test]
fn shipped_pack_has_a_week_of_different_valid_dailies_per_level() {
    let data = std::fs::read_to_string("../../web/puzzles.json").unwrap_or("[]".into());
    let puzzles: Vec<Puzzle> = serde_json::from_str(&data).unwrap();
    let mut unique = std::collections::BTreeSet::new();
    let mut counts = [0; 5];
    for p in puzzles {
        assert!(unique.insert(p.puzzle.clone()));
        counts[p.level as usize] += 1;
        let grid = parse(&p.puzzle).unwrap();
        assert_eq!(rate(&grid), Some(p));
    }
    assert!(counts.iter().all(|n| *n >= 21), "{counts:?}");
}
