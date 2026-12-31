// SPDX-License-Identifier: AGPL-3.0-or-later

use game::{Action, Game};
use serde_json::{Value, json};

const SOLUTION: &str = concat!(
    "123456789",
    "456789123",
    "789123456",
    "234567891",
    "567891234",
    "891234567",
    "345678912",
    "678912345",
    "912345678",
);

fn puzzle(blanks: &[usize]) -> String {
    let mut puzzle = SOLUTION.to_owned();
    for &cell in blanks {
        puzzle.replace_range(cell..=cell, "0");
    }
    puzzle
}

fn start(mode: &str, blanks: &[usize]) -> Game {
    Game::new(
        puzzle(blanks),
        SOLUTION.into(),
        mode.into(),
        0,
        false,
        vec![0],
    )
}

fn play(game: &mut Game, action: Value) -> String {
    game.apply(serde_json::from_value::<Action>(action).unwrap())
}

fn set(game: &mut Game, cell: usize, digit: u8) -> String {
    play(
        game,
        json!({"type":"set","cells":[cell],"digit":digit,"auto":false}),
    )
}

#[test]
fn givens_and_invalid_moves_never_change_the_board_or_history() {
    let mut game = start("custom", &[0]);
    let initial = serde_json::to_value(&game).unwrap();
    assert_eq!(set(&mut game, 1, 7), "given");
    assert_eq!(set(&mut game, 0, 0), "invalid");
    assert_eq!(set(&mut game, 0, 10), "invalid");
    assert_eq!(set(&mut game, 81, 3), "invalid");
    assert_eq!(
        play(&mut game, json!({"type":"set","cells":[],"digit":1})),
        "invalid"
    );
    assert_eq!(serde_json::to_value(&game).unwrap(), initial);
}

#[test]
fn classic_conflicts_are_editable_and_require_a_matching_row_column_or_box() {
    for (peer, digit) in [(7, 8), (27, 2), (10, 5)] {
        let mut game = start(
            "classic",
            &(0..81).filter(|&c| c != peer).collect::<Vec<_>>(),
        );
        assert_eq!(set(&mut game, 0, digit), "conflict", "peer {peer}");
        assert_eq!(game.grid.as_bytes()[0], b'0' + digit);
        assert_eq!(set(&mut game, 0, 1), "");
    }
    let mut game = start("classic", &(0..80).collect::<Vec<_>>());
    assert_eq!(set(&mut game, 0, 8), "");
    assert_eq!(game.status, "playing");
}

#[test]
fn erased_entries_can_be_undone_after_a_reload_and_a_win_is_final() {
    let mut game = start("assisted", &[0, 80]);
    assert_eq!(set(&mut game, 0, 1), "");
    assert_eq!(play(&mut game, json!({"type":"erase","cells":[0]})), "");
    assert_eq!(game.grid, game.puzzle);
    let mut resumed: Game = serde_json::from_str(&serde_json::to_string(&game).unwrap()).unwrap();
    assert_eq!(resumed.apply(Action::Undo), "");
    assert_eq!(resumed.grid, puzzle(&[80]));
    assert_eq!(set(&mut resumed, 80, 8), "");
    assert_eq!(resumed.status, "won");
    assert_eq!(resumed.apply(Action::Undo), "finished");
    assert_eq!(set(&mut resumed, 80, 8), "finished");
    assert_eq!(resumed.grid, SOLUTION);
}

fn mark(game: &mut Game, kind: &str, cells: &[usize], digit: u8) -> String {
    play(
        game,
        json!({"type":kind,"cells":cells,"digit":digit,"auto":false}),
    )
}

#[test]
fn multi_selection_applies_once_per_empty_cell_and_undo_restores_all_marks() {
    let mut game = start("assisted", &[0, 1, 80]);
    assert_eq!(mark(&mut game, "note", &[0, 0, 1, 3], 9), "");
    assert_eq!(
        (&game.notes[..4], game.history.len()),
        (&[256, 256, 0, 0][..], 1)
    );
    assert_eq!(mark(&mut game, "accent", &[0, 1], 9), "");
    assert_eq!((game.notes[0], game.accents[0]), (256, 256));
    assert_eq!(mark(&mut game, "strike", &[0, 1], 9), "");
    assert_eq!(
        (game.notes[0], game.accents[0], game.strikes[1]),
        (0, 0, 256)
    );
    assert_eq!(game.apply(Action::Undo), "");
    assert_eq!(
        (game.notes[0], game.accents[1], game.strikes[1]),
        (256, 256, 0)
    );
    assert_eq!(mark(&mut game, "erase", &[0, 1], 0), "");
    assert_eq!((game.notes[0], game.accents[1]), (0, 0));
    assert_eq!(mark(&mut game, "note", &[1, 81], 9), "invalid");
    assert_eq!(game.notes[1], 0);
}

#[test]
fn a_wrong_strike_is_visible_and_can_be_corrected() {
    let mut game = start("classic", &[0, 1]);
    assert_eq!(mark(&mut game, "strike", &[1], 2), "strike-conflict");
    assert_eq!(game.conflict(), Some((1, "wrong-strike")));
    assert_eq!(mark(&mut game, "strike", &[1], 2), "");
    assert_eq!((game.strikes[1], game.notes[1]), (0, 2));
    assert_eq!(game.conflict(), None);
    assert_eq!(set(&mut game, 0, 2), "conflict");
    assert_eq!(game.conflict(), Some((0, "wrong-entry")));
}

#[test]
fn placement_prunes_only_peer_marks_and_undo_restores_them() {
    let mut game = start("assisted", &[0, 1, 9, 10, 80]);
    mark(&mut game, "accent", &[0, 1, 9, 10, 80], 1);
    mark(&mut game, "note", &[1], 2);
    set(&mut game, 0, 1);
    assert_eq!(
        (
            game.notes[0],
            game.notes[1],
            game.accents[9],
            game.notes[10],
            game.notes[80]
        ),
        (0, 2, 0, 0, 1)
    );
    assert_eq!(mark(&mut game, "note", &[0], 8), "filled");
    game.apply(Action::Undo);
    assert_eq!(
        (
            game.notes[0],
            game.notes[1],
            game.accents[9],
            game.notes[10]
        ),
        (1, 3, 1, 1)
    );
}

#[test]
fn start_notes_derive_candidates_without_erasing_player_exclusions() {
    let mut game = start("assisted", &[0, 1, 9, 10, 80]);
    mark(&mut game, "strike", &[1], 9);
    mark(&mut game, "accent", &[0], 1);
    assert_eq!(game.apply(Action::Autonote), "");
    assert_eq!(
        (
            game.notes[0],
            game.accents[0],
            game.notes[1],
            game.notes[2],
            game.notes[80]
        ),
        (1, 1, 2, 0, 128)
    );
    assert_eq!(game.strikes[1], 256);
    game.apply(Action::Undo);
    assert_eq!(game.notes[1], 0);
}

#[test]
fn auto_completion_is_local_reversible_and_disabled_for_classic_daily() {
    for (mode, daily, expected) in [
        ("assisted", true, puzzle(&[80])),
        ("classic", true, puzzle(&[1, 80])),
        ("classic", false, puzzle(&[80])),
    ] {
        let mut game = start(mode, &[0, 1, 80]);
        game.daily = daily;
        game.apply(Action::Autonote);
        play(
            &mut game,
            json!({"type":"set","cells":[0],"digit":1,"auto":true}),
        );
        assert_eq!(game.grid, expected, "{mode} daily={daily}");
        game.apply(Action::Undo);
        assert_eq!(game.grid, game.puzzle);
        assert_eq!(game.notes[1], 2);
    }
}

#[test]
fn auto_completion_leaves_missing_and_incorrect_notes_alone() {
    let mut game = start("assisted", &[0, 1, 2, 9]);
    mark(&mut game, "note", &[9], 4);
    mark(&mut game, "note", &[1], 4);
    play(
        &mut game,
        json!({"type":"set","cells":[0],"digit":1,"auto":true}),
    );
    assert_eq!(game.grid, puzzle(&[1, 2]));
}

#[test]
fn points_use_completed_intervals_at_the_time_of_entry() {
    for (daily, seconds, points) in [
        (false, 5, 1000),
        (false, 6, 999),
        (false, 7, 999),
        (false, 30, 995),
        (true, 4, 1000),
        (true, 5, 999),
        (true, 6, 999),
        (true, 30, 994),
        (true, 4_999, 1),
        (true, 5_000, 0),
        (false, u32::MAX, 0),
    ] {
        let mut game = start("classic", &[0, 1]);
        game.daily = daily;
        assert_eq!(
            play(&mut game, json!({"type":"tick","seconds":seconds})),
            ""
        );
        set(&mut game, 0, 1);
        game.apply(Action::Tick { seconds: 30 });
        assert_eq!(game.points[0], points, "daily={daily} seconds={seconds}");
        assert_eq!(game.score, i32::from(points));
    }
}

#[test]
fn undo_restores_original_entry_value_without_rewinding_time() {
    let mut game = start("classic", &[0, 1]);
    set(&mut game, 0, 1);
    game.apply(Action::Tick { seconds: 30 });
    play(&mut game, json!({"type":"erase","cells":[0]}));
    assert_eq!(game.score, 0);
    game.apply(Action::Undo);
    assert_eq!(game.score, 1000);
    game.apply(Action::Undo);
    assert_eq!(game.seconds, 30);
    set(&mut game, 0, 1);
    assert_eq!(game.score, 995);
}

#[test]
fn repeated_hint_views_and_undo_do_not_charge_twice_or_refund() {
    let mut game = start("arcade", &[0, 1]);
    assert_eq!(play(&mut game, json!({"type":"hint","tech":0})), "");
    assert_eq!((game.hearts, game.score, game.hints), (11, -1000, 1));
    set(&mut game, 0, 1);
    game.apply(Action::Hint { tech: 0 });
    assert_eq!((game.hearts, game.score, game.hints), (10, -1000, 2));
    game.apply(Action::Undo);
    let mut resumed: Game = serde_json::from_value(serde_json::to_value(game).unwrap()).unwrap();
    resumed.apply(Action::Hint { tech: 0 });
    assert_eq!(
        (resumed.hearts, resumed.score, resumed.hints),
        (10, -2000, 2)
    );
    assert_eq!(resumed.used, [0]);
}

#[test]
fn arcade_pays_for_errors_without_placing_them_and_can_finish_at_zero() {
    let mut game = start("arcade", &[0, 1]);
    set(&mut game, 0, 1);
    for expected in [8, 4, 0, 0] {
        assert_eq!(set(&mut game, 1, 1), "mistake");
        assert_eq!(game.hearts, expected);
        assert_eq!(game.grid, puzzle(&[1]));
        assert_eq!(game.status, "playing");
    }
    game.apply(Action::Undo);
    assert_eq!((game.grid.as_str(), game.hearts), (game.puzzle.as_str(), 0));
    set(&mut game, 0, 1);
    set(&mut game, 1, 2);
    assert_eq!((game.status.as_str(), game.score), ("won", 2000));
}

#[test]
fn only_whole_hearts_increase_a_finished_arcade_score() {
    for (daily, hint, finished) in [(false, -1000, 11000), (true, -10000, 12000)] {
        let mut game = start("arcade", &[0, 1]);
        game.daily = daily;
        game.apply(Action::Hint { tech: 0 });
        assert_eq!(game.score, hint);
        set(&mut game, 0, 1);
        assert_eq!(game.score, hint + 1000);
        set(&mut game, 1, 2);
        assert_eq!((game.hearts, game.score), (11, finished));
    }
}

#[test]
fn earned_techniques_are_distinct_and_exclude_shown_hints() {
    let mut game = start("classic", &[0, 1]);
    game.techniques = vec![0, 1, 2, 2, 30];
    assert!(game.earned().is_empty());
    assert_eq!(game.apply(Action::Hint { tech: 31 }), "invalid");
    game.apply(Action::Hint { tech: 1 });
    set(&mut game, 0, 1);
    game.apply(Action::Undo);
    set(&mut game, 0, 1);
    set(&mut game, 1, 2);
    assert_eq!(game.earned(), [0, 2, 30]);
    assert_eq!(game.earned(), [0, 2, 30]);
}

#[test]
fn recovery_locates_the_last_solvable_board_and_revokes_learning() {
    for wrong in ["set", "strike"] {
        let mut game = start("assisted", &[0, 1, 2]);
        assert_eq!(game.apply(Action::Recover), "no-conflict");
        set(&mut game, 0, 1);
        if wrong == "set" {
            set(&mut game, 1, 3);
        } else {
            mark(&mut game, "strike", &[1], 2);
        }
        mark(&mut game, "accent", &[2], 4);
        let reason = if wrong == "set" {
            "wrong-entry"
        } else {
            "wrong-strike"
        };
        assert_eq!(game.apply(Action::Hint { tech: 1 }), reason);
        assert_eq!(game.apply(Action::Recover), "");
        assert_eq!(game.grid, puzzle(&[1, 2]));
        assert_eq!(game.conflict(), None);
        assert_eq!(
            (game.notes[2], game.hints, game.score, game.recovered),
            (0, 0, -4000, 1)
        );
        assert_eq!(game.history.len(), 1);
        set(&mut game, 1, 2);
        set(&mut game, 2, 3);
        assert_eq!(game.status, "won");
        assert!(game.earned().is_empty());
    }
}

#[test]
fn recovery_does_not_destroy_the_current_board_if_no_solution_is_in_history() {
    let mut game = start("classic", &[0, 1]);
    set(&mut game, 0, 2);
    game.history.clear();
    mark(&mut game, "note", &[1], 3);
    let previous = serde_json::to_value(&game).unwrap();
    assert_eq!(game.apply(Action::Recover), "no-history");
    assert_eq!(serde_json::to_value(&game).unwrap(), previous);
}

#[test]
fn eternal_stops_immediately_when_the_last_quarter_is_spent() {
    for final_hint in [true, false] {
        let mut game = start("eternal", &[0, 1]);
        assert_eq!(game.apply(Action::Recover), "recovery-disabled");
        set(&mut game, 0, 2);
        set(&mut game, 0, 2);
        if final_hint {
            for tech in 0..4 {
                game.apply(Action::Hint { tech });
            }
        } else {
            set(&mut game, 0, 2);
        }
        assert_eq!((game.status.as_str(), game.hearts), ("lost", 0));
        assert_eq!(set(&mut game, 0, 1), "finished");
        assert_eq!(game.apply(Action::Undo), "finished");
    }
}

#[test]
fn only_a_won_eternal_round_advances_and_carries_hearts_and_score_once() {
    let next =
        json!({"type":"next","puzzle":puzzle(&[1]),"solution":SOLUTION,"level":0,"techniques":[0]});
    let mut game = start("eternal", &[0]);
    assert_eq!(play(&mut game, next.clone()), "next-disabled");
    set(&mut game, 0, 2);
    set(&mut game, 0, 1);
    assert_eq!(
        (game.status.as_str(), game.hearts, game.score, game.round),
        ("won", 9, 1000, 1)
    );
    assert_eq!(play(&mut game, next.clone()), "");
    assert_eq!(
        (game.hearts, game.score, game.run_score, game.round),
        (9, 0, 1000, 2)
    );
    assert_eq!(play(&mut game, next), "next-disabled");
    assert!(game.history.is_empty());
    set(&mut game, 1, 2);
    assert_eq!(
        (game.status.as_str(), game.hearts, game.round),
        ("won", 10, 2)
    );
}

#[test]
fn each_deduction_counts_towards_score_but_level_is_not_a_bonus() {
    for (techniques, points, penalty) in [
        (vec![0, 1], 1000, -1000),
        (vec![0, 1, 2, 3, 3], 1300, -769),
        (vec![1, 1, 1], 1100, -909),
        (vec![9, 9], 1500, -667),
        (vec![30], 1500, -667),
        (vec![2, 7, 25], 1800, -556),
        (vec![2, 14, 25], 2000, -500),
        (vec![2, 2, 2, 7, 14], 1900, -526),
    ] {
        let mut game = start("classic", &[0, 1]);
        game.level = 2;
        game.techniques = techniques;
        game.apply(Action::Hint { tech: 0 });
        assert_eq!(game.score, penalty);
        set(&mut game, 0, 1);
        set(&mut game, 1, 2);
        assert_eq!(game.score, points);
    }
}

#[test]
fn all_techniques_have_individually_weighted_counts() {
    // Forty uses separate even the 0.025 increments after one-decimal rounding.
    let scores = [
        1000, 1800, 5000, 5000, 5000, 9000, 9000, 10000, 9000, 10000, 13000, 13000, 13000, 13000,
        14000, 14000, 17000, 17000, 18000, 18000, 18000, 18000, 21000, 17000, 15000, 22000, 21000,
        21000, 12000, 20000, 23000,
    ];
    for (tech, score) in scores.into_iter().enumerate() {
        let mut game = start("classic", &[0]);
        game.techniques = vec![tech as u8; 40];
        set(&mut game, 0, 1);
        assert_eq!(game.score, score, "technique {tech}");
        assert_eq!(game.earned(), [tech as u8]);
    }
}

#[test]
fn final_score_rounds_the_single_precision_result_to_even() {
    for (techniques, entry, with_hint, points) in [
        (vec![9, 9], 995, false, 1492),
        (vec![9, 9], 997, false, 1496),
        (vec![10], 775, false, 1007),
        (vec![5], 7, true, -827),
    ] {
        let mut game = start("classic", &[0]);
        game.techniques = techniques;
        game.seconds = (1000 - entry) * 6;
        if with_hint {
            game.apply(Action::Hint { tech: 0 });
        }
        set(&mut game, 0, 1);
        assert_eq!(game.score, points);
    }
}

#[test]
fn corrupt_saves_are_rejected_before_any_move() {
    let mut game = start("assisted", &[0, 1]);
    set(&mut game, 0, 1);
    game.apply(Action::Hint { tech: 1 });
    let save = serde_json::to_value(&game).unwrap();
    assert!(game.valid());
    for (field, broken) in [
        ("/grid", json!("1")),
        ("/grid", json!("0".repeat(81))),
        ("/solution", json!("1".repeat(81))),
        ("/puzzle", json!(SOLUTION)),
        ("/mode", json!("speed")),
        ("/level", json!(5)),
        ("/techniques/0", json!(31)),
        ("/used/0", json!(31)),
        ("/hearts", json!(13)),
        ("/status", json!("won")),
        ("/round", json!(0)),
        ("/hints", json!(5)),
        ("/seen/0/strikes", json!([])),
        ("/strikes/1", json!(512)),
        ("/notes", json!([])),
        ("/accents/1", json!(8)),
        ("/points/0", json!(1001)),
        ("/score", json!(123)),
        ("/history/0/0/cell", json!(81)),
        ("/history/0/0/digit", json!(10)),
        ("/history/0/0/cell", json!(4)),
    ] {
        let mut copy = save.clone();
        *copy.pointer_mut(field).unwrap() = broken;
        let mut damaged: Game = serde_json::from_value(copy).unwrap();
        assert!(!damaged.valid(), "{field}");
        assert_eq!(damaged.apply(Action::Undo), "invalid", "{field}");
    }
}

#[test]
fn invalid_next_round_preserves_the_previous_result() {
    let mut game = start("eternal", &[0]);
    set(&mut game, 0, 1);
    let won = serde_json::to_value(&game).unwrap();
    for invalid in [SOLUTION, "123"] {
        let next =
            json!({"type":"next","puzzle":invalid,"solution":SOLUTION,"level":0,"techniques":[0]});
        assert_eq!(play(&mut game, next), "invalid");
        assert_eq!(serde_json::to_value(&game).unwrap(), won);
    }
}
