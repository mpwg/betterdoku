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
