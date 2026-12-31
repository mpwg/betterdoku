// SPDX-License-Identifier: AGPL-3.0-or-later
use solver::{candidates, count_solutions, solve};

#[test]
fn rejects_bad_inputs_and_stops_at_two_solutions() {
    for index in [1, 9, 10] {
        let mut puzzle = [0; 81];
        puzzle[0] = 3;
        puzzle[index] = 3;
        assert_eq!(solve(&puzzle), None);
        assert_eq!(count_solutions(&puzzle), 0);
    }
    let mut puzzle = [0; 81];
    assert_eq!(count_solutions(&puzzle), 2);
    puzzle[7] = u8::MAX;
    assert_eq!(count_solutions(&puzzle), 0);
    assert_eq!(solve(&puzzle), None);
    puzzle[..9].copy_from_slice(&[0, 2, 3, 4, 5, 6, 7, 8, 9]);
    puzzle[9] = 1;
    assert_eq!(solve(&puzzle), None);
}

#[test]
fn candidate_masks_combine_distinct_houses() {
    let mut puzzle = [0; 81];
    puzzle[8] = 2;
    puzzle[10] = 9;
    puzzle[72] = 1;
    let masks = candidates(&puzzle);
    assert_eq!(masks[0], 0b0_1111_1100);
    assert_eq!(masks[8], 0);
    assert_eq!(masks[10], 0);
    assert_eq!(masks[72], 0);
    assert_eq!(masks[40], 511);
}
