// SPDX-License-Identifier: AGPL-3.0-or-later
use betterdoku_wasm::execute;
use serde_json::json;
const DEMO: &str =
    "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
#[test]
fn import_game_and_hint() {
    for (input, reason) in [
        ("2".into(), "format"),
        ("0".repeat(81), "multiple"),
        ("2".repeat(81), "none"),
    ] {
        assert_eq!(
            execute(json!({"op":"open","puzzle":input,"mode":"custom"}))["error"],
            reason
        );
    }
    let result = execute(json!({"op":"open","puzzle":DEMO,"mode":"custom"}));
    let g = &result["game"];
    assert_eq!(g["grid"], DEMO);
    assert_eq!(result["masks"][40], 16);
    let step = execute(json!({"op":"hint","game":g}));
    assert_eq!(step["step"]["tech"], 0);
    let move_result =
        execute(json!({"op":"apply","game":g,"action":{"type":"set","cells":[40],"digit":5}}));
    assert_eq!(move_result["event"], "");
    assert_eq!(move_result["masks"][40], 0);
    assert_eq!(
        move_result["game"]["grid"].as_str().unwrap().as_bytes()[40],
        b'5'
    );
    assert_eq!(
        execute(json!({"op":"check","game":move_result["game"]}))["valid"],
        true
    );
}
#[test]
fn rejects_broken_saves_and_exposes_a_teaching_example() {
    assert_ne!(
        execute(json!({"op":"check","game":{"grid":"bogus"}}))["valid"],
        true
    );
    let result = execute(json!({"op":"exercise","tech":0}));
    assert_eq!(result["step"]["tech"], 0);
    assert_eq!(result["masks"].as_array().unwrap().len(), 81);
}

#[test]
fn restores_missing_technique_multiplicities_and_recalculates_a_saved_score() {
    let rating = execute(json!({"op":"rate","puzzle":DEMO}));
    assert_eq!(rating["techniques"], json!(vec![0; 51]));
    let game = execute(json!({"op":"open","mode":"custom","puzzle":DEMO}))["game"].take();
    let mut saved = execute(
        json!({"op":"apply","game":game,"action":{"type":"set","cells":[40],"digit":5}}),
    )["game"]
        .take();
    saved["techniques"] = json!([0]);
    saved["score"] = json!(1300);
    let fixed = execute(json!({"op":"regrade","game":saved}));
    assert_eq!(fixed["score"], 1000);
    assert_eq!(fixed["techniques"], rating["techniques"]);
    assert_eq!(fixed["grid"], saved["grid"]);
    assert_eq!(fixed["history"], saved["history"]);
    saved["notes"] = json!([]);
    assert_eq!(
        execute(json!({"op":"regrade","game":saved}))["error"],
        "invalid"
    );
}
