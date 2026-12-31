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
