// SPDX-License-Identifier: AGPL-3.0-or-later
use solver::{Step, candidates, exercise, find_step, next_step, next_step_with_givens};

#[test]
fn prioritizes_naked_single_over_hidden_single() {
    let grid = [0; 81];
    let mut masks = candidates(&grid);
    for m in &mut masks[1..9] {
        *m &= !1;
    }
    assert!(next_step(&grid, &masks, 0).is_none());
    assert_eq!(
        next_step(&grid, &masks, 1),
        Some(Step {
            tech: 1,
            cells: vec![0],
            place: Some((0, 1)),
            remove: vec![]
        })
    );
    masks[80] = 256;
    assert_eq!(
        next_step_with_givens(&grid, &grid, &masks, 4),
        Some(Step {
            tech: 0,
            cells: vec![80],
            place: Some((80, 9)),
            remove: vec![]
        })
    );
    assert!(find_step(&grid, &masks, 255).is_none());
}

#[test]
fn exercises_offer_the_requested_single() {
    for tech in 0..=1 {
        let (_, grid, masks) = exercise(tech);
        assert!(find_step(&grid, &masks, tech).is_some());
    }
}

#[test]
fn malformed_masks_or_givens_suppress_hints() {
    let grid = [0; 81];
    let mut masks = candidates(&grid);
    masks[0] = 1;
    let mut givens = grid;
    givens[80] = 2;
    assert!(next_step_with_givens(&givens, &grid, &masks, 4).is_none());
    for invalid in [0, 512, 1023] {
        masks[1] = invalid;
        assert!(next_step(&grid, &masks, 4).is_none());
    }
}

#[test]
fn ambiguous_clues_cannot_license_a_rectangle_deduction() {
    let grid = [0; 81];
    let mut masks = candidates(&grid);
    for i in [0, 3, 9] {
        masks[i] = 3;
    }
    masks[12] = 7;
    assert!(find_step(&grid, &masks, 18).is_none());
}

#[test]
fn checked_analysis_differentiates_solved_stuck_and_contradiction() {
    use solver::{Analysis, analyze, solve};
    let (givens, current, masks) = exercise(9);
    assert_eq!(analyze(&givens, &current, &masks, 1), Analysis::Stuck);
    assert_eq!(
        analyze(&givens, &current, &masks, 2),
        Analysis::Step(find_step(&current, &masks, 9).unwrap())
    );
    let solved = solve(&givens).unwrap();
    assert_eq!(analyze(&givens, &solved, &[0; 81], 4), Analysis::Solved);
    let mut invalid = solved;
    invalid[0] = invalid[1];
    assert_eq!(
        analyze(&invalid, &invalid, &[0; 81], 4),
        Analysis::Contradiction
    );
    let mut missing = masks;
    let i = current.iter().position(|&d| d == 0).unwrap();
    missing[i] &= !(1 << (solved[i] - 1));
    assert_ne!(missing[i], 0);
    assert_eq!(
        analyze(&givens, &current, &missing, 4),
        Analysis::Contradiction
    );
}

#[test]
fn conflicting_masks_are_rejected_even_without_duplicate_entries() {
    use solver::{Analysis, analyze};
    let grid = [0; 81];
    let mut masks = candidates(&grid);
    masks[0] = 1;
    masks[10] = 1;
    assert_eq!(analyze(&grid, &grid, &masks, 4), Analysis::Contradiction);
    masks = candidates(&grid);
    for m in &mut masks[72..] {
        *m &= !1;
    }
    assert_eq!(analyze(&grid, &grid, &masks, 4), Analysis::Contradiction);
}

#[test]
fn no_rectangle_can_infer_uniqueness_from_the_current_grid() {
    use solver::{count_solutions, find_step_with_givens};
    for tech in [15, 18, 19, 20] {
        let (original, current, masks) = exercise(tech);
        assert_eq!(count_solutions(&current), 1);
        assert!(find_step_with_givens(&original, &current, &masks, tech).is_some());
        // Exactly the same current grid could also have been reached by
        // guessing in a puzzle with many completions.
        assert_eq!(
            find_step_with_givens(&[0; 81], &current, &masks, tech),
            None
        );
    }
}
