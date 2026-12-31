// SPDX-License-Identifier: AGPL-3.0-or-later
use game::{Action, Game};
use generator::{encode, parse, rate};
use serde::Deserialize;
use serde_json::{Value, json};
use solver::{candidates, count_solutions, solve};
use std::cell::RefCell;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    Rate {
        puzzle: String,
    },
    Regrade {
        game: Game,
    },
    Open {
        puzzle: String,
        mode: String,
        #[serde(default)]
        daily: bool,
        level: Option<u8>,
        techniques: Option<Vec<u8>>,
    },
    Apply {
        game: Game,
        action: Action,
    },
    Hint {
        game: Game,
    },
    Check {
        game: Game,
    },
    Exercise {
        tech: u8,
    },
    Generate {
        seed: u32,
        level: u8,
    },
}

fn snapshot(game: Game, event: String) -> Value {
    let masks = candidates(&parse(&game.grid).expect("validated grid"));
    json!({"game":game,"event":event,"masks":&masks[..],"earned":game.earned()})
}

pub fn execute(input: Value) -> Value {
    let Ok(req) = serde_json::from_value::<Request>(input) else {
        return json!({"error":"invalid"});
    };
    match req {
        Request::Rate { puzzle } => json!(parse(&puzzle).and_then(|grid| rate(&grid))),
        Request::Regrade { mut game } => {
            let Some(grid) = parse(&game.puzzle) else {
                return json!({"error":"invalid"});
            };
            if game.techniques.iter().any(|&id| id > 30) || count_solutions(&grid) != 1 {
                return json!({"error":"invalid"});
            }
            game.regrade(rate(&grid).map(|p| p.techniques).unwrap_or_default());
            if !game.valid() {
                return json!({"error":"invalid"});
            }
            json!(game)
        }
        Request::Open {
            puzzle,
            mode,
            daily,
            level,
            techniques,
        } => {
            let Some(grid) = parse(&puzzle) else {
                return json!({"error":"format"});
            };
            match count_solutions(&grid) {
                0 => return json!({"error":"none"}),
                1 => {}
                _ => return json!({"error":"multiple"}),
            }
            if !grid.contains(&0) {
                return json!({"error":"complete"});
            }
            let solution = solve(&grid).expect("unique solution");
            let (level, techniques) = match (level, techniques) {
                (Some(l), Some(t)) if mode != "custom" => (l, t),
                _ => rate(&grid)
                    .map(|p| (p.level, p.techniques))
                    .unwrap_or((4, vec![])),
            };
            let game = Game::new(
                encode(&grid),
                encode(&solution),
                mode,
                level,
                daily,
                techniques,
            );
            if !game.valid() {
                return json!({"error":"invalid"});
            }
            snapshot(game, String::new())
        }
        Request::Apply { mut game, action } if game.valid() => {
            let event = game.apply(action);
            if !game.valid() {
                return json!({"error":"invalid"});
            }
            snapshot(game, event)
        }
        Request::Hint { game } if game.valid() => {
            if let Some((cell, error)) = game.conflict() {
                return json!({"error":error,"cell":cell});
            }
            let grid = parse(&game.grid).unwrap();
            let clues = parse(&game.puzzle).unwrap();
            let mut masks = candidates(&grid);
            for (mask, strikes) in masks.iter_mut().zip(game.strikes) {
                *mask &= !strikes;
            }
            let step = solver::next_step_with_givens(&clues, &grid, &masks, 4);
            json!({"step":step})
        }
        Request::Check { game } => {
            json!({"valid":game.valid() && count_solutions(&parse(&game.puzzle).unwrap())==1})
        }
        Request::Exercise { tech } if tech <= 30 => {
            let (clues, grid, masks) = solver::exercise(tech);
            let step = solver::find_step_with_givens(&clues, &grid, &masks, tech);
            json!({"puzzle":encode(&clues),"grid":encode(&grid),"masks":&masks[..],"step":step})
        }
        Request::Generate { seed, level } if level < 5 => json!(generator::generate(seed, level)),
        _ => json!({"error":"invalid"}),
    }
}

// Each browser context owns a separate module. A call borrows this buffer only
// until it returns, so no heap handles or unsafe slice reconstruction are needed.
thread_local! {static MAILBOX:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    MAILBOX.with_borrow_mut(|b| {
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dispatch() -> usize {
    MAILBOX.with_borrow_mut(|b| {
        let result = execute(serde_json::from_slice(b).unwrap_or(Value::Null));
        b.clear();
        serde_json::to_writer(&mut *b, &result).expect("serializable value");
        b.len()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    MAILBOX.with_borrow(|b| b.as_ptr())
}
