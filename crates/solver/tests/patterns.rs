// SPDX-License-Identifier: AGPL-3.0-or-later
use solver::{Masks, find_step};

const FULL: Masks = [511; 81];

fn check(tech: u8, masks: &Masks, cells: &[usize], remove: &[(usize, u8)]) {
    let mut step =
        find_step(&[0; 81], masks, tech).unwrap_or_else(|| panic!("missing technique {tech}"));
    assert_eq!(step.tech, tech);
    assert!(step.place.is_none());
    step.cells.sort_unstable();
    assert_eq!(step.cells, cells);
    step.remove.sort_unstable();
    assert_eq!(step.remove, remove);
}

#[test]
fn distinguishes_unsplit_and_split_subsets() {
    for (naked, hidden, cells) in [
        (2, 6, &[0, 1][..]),
        (5, 7, &[0, 3]),
        (8, 11, &[0, 1, 2]),
        (10, 12, &[0, 3, 7]),
        (13, 17, &[0, 2, 4, 6]),
    ] {
        let mut masks = FULL;
        let set = (1 << cells.len()) - 1;
        for &i in cells {
            masks[i] = set;
        }
        let targets = (0..81)
            .filter(|i| !cells.contains(i) && (*i < 9 || cells[1] == 1 && *i < 27 && *i % 9 < 3));
        let remove: Vec<_> = targets
            .flat_map(|i| (1..=cells.len() as u8).map(move |d| (i, d)))
            .collect();
        check(naked, &masks, cells, &remove);
        masks = FULL;
        for (i, m) in masks[..9].iter_mut().enumerate() {
            if !cells.contains(&i) {
                *m &= !set;
            }
        }
        let remove: Vec<_> = cells
            .iter()
            .flat_map(|&i| (cells.len() as u8 + 1..=9).map(move |d| (i, d)))
            .collect();
        check(hidden, &masks, cells, &remove);
    }
}

#[test]
fn box_line_intersections_work_in_both_directions() {
    let mut masks = FULL;
    for m in &mut masks[2..9] {
        *m &= !1;
    }
    check(
        3,
        &masks,
        &[0, 1],
        &[(9, 1), (10, 1), (11, 1), (18, 1), (19, 1), (20, 1)],
    );
    masks = FULL;
    for i in [2, 9, 10, 11, 18, 19, 20] {
        masks[i] &= !1;
    }
    check(
        4,
        &masks,
        &[0, 1],
        &[(3, 1), (4, 1), (5, 1), (6, 1), (7, 1), (8, 1)],
    );
}

#[test]
fn y_and_xyz_wings_require_their_respective_visibility() {
    let mut masks = FULL;
    masks[0] = 3;
    masks[3] = 5;
    masks[10] = 6;
    check(
        14,
        &masks,
        &[0, 3, 10],
        &[(1, 3), (2, 3), (12, 3), (13, 3), (14, 3)],
    );
    assert!(find_step(&[0; 81], &masks, 16).is_none());
    masks[0] = 7;
    check(16, &masks, &[0, 3, 10], &[(1, 3), (2, 3)]);
    assert!(find_step(&[0; 81], &masks, 14).is_none());
}

#[test]
fn basic_and_finned_fish_only_remove_in_cover_lines() {
    for (n, plain, finned) in [(2, 9, 28), (3, 21, 29), (4, 22, 30)] {
        let rows = &[0, 3, 6, 8][..n];
        let cols = &[0, 3, 6, 8][..n];
        let mut masks = FULL;
        let mut pattern = vec![];
        let mut remove = vec![];
        for (i, m) in masks.iter_mut().enumerate() {
            if rows.contains(&(i / 9)) {
                if cols.contains(&(i % 9)) {
                    pattern.push(i);
                } else {
                    *m &= !1;
                }
            } else if cols.contains(&(i % 9)) {
                remove.push((i, 1));
            }
        }
        check(plain, &masks, &pattern, &remove);
        masks[1] |= 1;
        pattern.insert(1, 1);
        check(finned, &masks, &pattern, &[(9, 1), (18, 1)]);
        assert!(find_step(&[0; 81], &masks, plain).is_none());
    }
}

fn restrict(masks: &mut Masks, line: impl Iterator<Item = usize>, keep: &[usize]) {
    for i in line {
        if !keep.contains(&i) {
            masks[i] &= !1;
        }
    }
}

#[test]
fn skyscraper_uses_parallel_links() {
    let mut m = FULL;
    restrict(&mut m, 0..9, &[0, 3]);
    restrict(&mut m, 27..36, &[27, 31]);
    check(
        23,
        &m,
        &[0, 3, 27, 31],
        &[(13, 1), (22, 1), (39, 1), (48, 1)],
    );
    m[35] |= 1;
    assert!(find_step(&[0; 81], &m, 23).is_none());
}

#[test]
fn kite_joins_distinct_cells_in_the_same_box() {
    let mut m = FULL;
    restrict(&mut m, 0..9, &[0, 4]);
    restrict(&mut m, (1..81).step_by(9), &[10, 37]);
    check(24, &m, &[0, 4, 10, 37], &[(40, 1)]);
    m[10] &= !1;
    m[55] |= 1;
    assert!(find_step(&[0; 81], &m, 24).is_none());
}

#[test]
fn empty_rectangle_requires_two_arms_and_an_external_link() {
    let mut m = FULL;
    restrict(
        &mut m,
        [0, 1, 2, 9, 10, 11, 18, 19, 20].into_iter(),
        &[1, 2, 9, 18],
    );
    restrict(&mut m, (3..81).step_by(9), &[3, 30]);
    check(25, &m, &[1, 2, 3, 9, 18, 30], &[(27, 1)]);
    m[10] |= 1;
    assert!(find_step(&[0; 81], &m, 25).is_none());
}

#[test]
fn coloring_trap_and_color_contradiction_are_distinct() {
    let mut m = FULL;
    restrict(&mut m, 0..9, &[0, 3]);
    restrict(&mut m, (3..81).step_by(9), &[3, 39]);
    restrict(&mut m, 36..45, &[37, 39]);
    check(
        26,
        &m,
        &[0, 3, 37, 39],
        &[(10, 1), (19, 1), (27, 1), (45, 1)],
    );
    assert!(find_step(&[0; 81], &m, 27).is_none());
    m = FULL;
    restrict(&mut m, 0..9, &[0, 1]);
    restrict(&mut m, (1..81).step_by(9), &[1, 10]);
    check(27, &m, &[0, 1, 10], &[(0, 1), (10, 1)]);
    assert!(find_step(&[0; 81], &m, 26).is_none());
}
