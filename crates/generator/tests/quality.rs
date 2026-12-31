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
