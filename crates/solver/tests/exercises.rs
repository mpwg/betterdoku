// SPDX-License-Identifier: AGPL-3.0-or-later
use solver::{
    Step, candidates, count_solutions, exercise, find_step_with_givens, next_step_with_givens,
    solve,
};

fn expected_steps() -> [Step; 31] {
    [
        // 0. Naked Single
        Step {
            tech: 0,
            cells: vec![80],
            place: Some((80, 6)),
            remove: vec![],
        },
        // 1. Hidden Single
        Step {
            tech: 1,
            cells: vec![19],
            place: Some((19, 6)),
            remove: vec![],
        },
        // 2. Naked Pair
        Step {
            tech: 2,
            cells: vec![1, 11],
            place: None,
            remove: vec![(2, 5)],
        },
        // 3. Locked Candidate
        Step {
            tech: 3,
            cells: vec![30, 39],
            place: None,
            remove: vec![(31, 4)],
        },
        // 4. Pointing Tuple
        Step {
            tech: 4,
            cells: vec![63, 64],
            place: None,
            remove: vec![(67, 8)],
        },
        // 5. Naked Pair (split)
        Step {
            tech: 5,
            cells: vec![56, 57],
            place: None,
            remove: vec![(62, 1)],
        },
        // 6. Hidden Pair
        Step {
            tech: 6,
            cells: vec![60, 79],
            place: None,
            remove: vec![(60, 3)],
        },
        // 7. Hidden Pair (split)
        Step {
            tech: 7,
            cells: vec![23, 50],
            place: None,
            remove: vec![(23, 7)],
        },
        // 8. Naked Triple
        Step {
            tech: 8,
            cells: vec![59, 66, 76],
            place: None,
            remove: vec![(58, 5)],
        },
        // 9. X-Wing
        Step {
            tech: 9,
            cells: vec![0, 4, 36, 40],
            place: None,
            remove: vec![(27, 3)],
        },
        // 10. Naked Triple (split)
        Step {
            tech: 10,
            cells: vec![45, 52, 53],
            place: None,
            remove: vec![(48, 1)],
        },
        // 11. Hidden Triple
        Step {
            tech: 11,
            cells: vec![55, 72, 74],
            place: None,
            remove: vec![(55, 9)],
        },
        // 12. Hidden Triple (split)
        Step {
            tech: 12,
            cells: vec![38, 39, 40],
            place: None,
            remove: vec![(39, 5)],
        },
        // 13. Naked Quadruple
        Step {
            tech: 13,
            cells: vec![30, 32, 39, 48],
            place: None,
            remove: vec![(40, 3), (41, 3)],
        },
        // 14. Y-Wing
        Step {
            tech: 14,
            cells: vec![11, 38, 42],
            place: None,
            remove: vec![(15, 8)],
        },
        // 15. Avoidable Rectangle
        Step {
            tech: 15,
            cells: vec![30, 34, 48, 52],
            place: Some((34, 3)),
            remove: vec![],
        },
        // 16. XYZ-Wing
        Step {
            tech: 16,
            cells: vec![1, 11, 56],
            place: None,
            remove: vec![(2, 3)],
        },
        // 17. Hidden Quadruple
        Step {
            tech: 17,
            cells: vec![28, 29, 46, 47],
            place: None,
            remove: vec![(28, 8), (29, 6), (29, 8)],
        },
        // 18. Unique Rectangle
        Step {
            tech: 18,
            cells: vec![64, 71, 73, 80],
            place: Some((64, 2)),
            remove: vec![],
        },
        // 19. Hidden Rectangle
        Step {
            tech: 19,
            cells: vec![31, 32, 76, 77],
            place: Some((77, 5)),
            remove: vec![],
        },
        // 20. Pointing Rectangle
        Step {
            tech: 20,
            cells: vec![9, 11, 54, 56],
            place: None,
            remove: vec![(65, 6)],
        },
        // 21. Swordfish
        Step {
            tech: 21,
            cells: vec![10, 14, 37, 42, 50, 51],
            place: None,
            remove: vec![(13, 7)],
        },
        // 22. Jellyfish
        Step {
            tech: 22,
            cells: vec![4, 7, 32, 34, 50, 53, 76, 80],
            place: None,
            remove: vec![(13, 8)],
        },
        // 23. Skyscraper
        Step {
            tech: 23,
            cells: vec![10, 16, 34, 46],
            place: None,
            remove: vec![(29, 9)],
        },
        // 24. Two String Kite
        Step {
            tech: 24,
            cells: vec![2, 9, 14, 47],
            place: None,
            remove: vec![(50, 9)],
        },
        // 25. Empty Rectangle
        Step {
            tech: 25,
            cells: vec![10, 35, 37, 42],
            place: None,
            remove: vec![(17, 2)],
        },
        // 26. Color Chain
        Step {
            tech: 26,
            cells: vec![21, 23, 33, 41, 44, 60],
            place: None,
            remove: vec![(57, 4)],
        },
        // 27. Color Contradiction
        Step {
            tech: 27,
            cells: vec![0, 7, 11, 15, 57, 60, 63, 66],
            place: None,
            remove: vec![(7, 1), (11, 1), (57, 1), (60, 1), (63, 1)],
        },
        // 28. Finned X-Wing
        Step {
            tech: 28,
            cells: vec![27, 35, 71, 72, 80],
            place: None,
            remove: vec![(79, 8)],
        },
        // 29. Finned Swordfish
        Step {
            tech: 29,
            cells: vec![9, 12, 21, 47, 48, 72, 74],
            place: None,
            remove: vec![(13, 5)],
        },
        // 30. Finned Jellyfish
        Step {
            tech: 30,
            cells: vec![1, 3, 40, 43, 44, 46, 49, 57, 62],
            place: None,
            remove: vec![(35, 3)],
        },
    ]
}

#[test]
fn exercises_match_each_action_and_preserve_the_unique_solution() {
    for expected in expected_steps() {
        let tech = expected.tech;
        let (givens, current, masks) = exercise(tech);
        assert_eq!(count_solutions(&givens), 1, "technique {tech}");
        let solution = solve(&givens).unwrap();
        for (i, &digit) in solution.iter().enumerate() {
            if current[i] == 0 {
                assert_ne!(masks[i] & (1 << (digit - 1)), 0);
            } else {
                assert_eq!(current[i], digit);
            }
        }
        let step = find_step_with_givens(&givens, &current, &masks, tech).unwrap();
        assert_eq!(step, expected);
        if let Some((i, d)) = step.place {
            assert_eq!(d, solution[i]);
        }
        for &(i, d) in &step.remove {
            assert_ne!(d, solution[i]);
            assert_ne!(masks[i] & (1 << (d - 1)), 0);
        }
        let level = match tech {
            0 => 0,
            1..=4 => 1,
            5..=9 => 2,
            10..=15 => 3,
            _ => 4,
        };
        assert_eq!(
            next_step_with_givens(&givens, &current, &masks, level),
            Some(step)
        );
        if level > 0 {
            assert_eq!(
                next_step_with_givens(&givens, &current, &masks, level - 1),
                None
            );
        }
    }
}

#[test]
fn every_exercise_is_reachable_by_logical_deductions() {
    for tech in 0..31 {
        let (givens, target, expected) = exercise(tech);
        let mut current = givens;
        let mut masks = candidates(&current);
        for _ in 0..=729 {
            if current == target && masks == expected {
                break;
            }
            let step = next_step_with_givens(&givens, &current, &masks, 4)
                .unwrap_or_else(|| panic!("cannot reach {tech}"));
            if let Some((i, d)) = step.place {
                current[i] = d;
                for (m, legal) in masks.iter_mut().zip(candidates(&current)) {
                    *m &= legal;
                }
            }
            for (i, d) in step.remove {
                masks[i] &= !(1 << (d - 1));
            }
        }
        assert_eq!((current, masks), (target, expected), "technique {tech}");
    }
}

#[test]
fn no_technique_finds_a_pattern_in_unconstrained_candidates() {
    let grid = [0; 81];
    for tech in 0..=31 {
        assert_eq!(
            find_step_with_givens(&grid, &grid, &candidates(&grid), tech),
            None,
            "technique {tech}"
        );
    }
}

#[test]
fn the_target_deduction_exhausts_its_technique_in_each_exercise() {
    for step in expected_steps() {
        let tech = step.tech;
        let (givens, mut grid, mut masks) = exercise(tech);
        if let Some((i, d)) = step.place {
            grid[i] = d;
            for (m, legal) in masks.iter_mut().zip(candidates(&grid)) {
                *m &= legal;
            }
        }
        for (i, d) in step.remove {
            masks[i] &= !(1 << (d - 1));
        }
        assert_eq!(
            find_step_with_givens(&givens, &grid, &masks, tech),
            None,
            "technique {tech}"
        );
    }
}

#[test]
fn cycling_the_digits_preserves_every_training_target() {
    for expected in expected_steps() {
        let tech = expected.tech;
        let (original, current, masks) = exercise(tech);
        for shift in 1..=8 {
            let rotate = |d: u8| if d == 0 { 0 } else { (d - 1 + shift) % 9 + 1 };
            let givens = original.map(rotate);
            let grid = current.map(rotate);
            let masks = masks.map(|m| ((m << shift) | (m >> (9 - shift))) & 511);
            let step = find_step_with_givens(&givens, &grid, &masks, tech).unwrap();
            assert_eq!(
                step.cells, expected.cells,
                "technique {tech}, shift {shift}"
            );
            assert_eq!(step.place, expected.place.map(|(i, d)| (i, rotate(d))));
            let mut remove: Vec<_> = expected
                .remove
                .iter()
                .map(|&(i, d)| (i, rotate(d)))
                .collect();
            remove.sort_unstable();
            assert_eq!(step.remove, remove, "technique {tech}, shift {shift}");
        }
    }
}
