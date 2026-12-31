// SPDX-License-Identifier: AGPL-3.0-or-later
// Reference cases from Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Stream equivalent results on native Rust and Wasm for tests/platform.test.ts.
#[path = "../tests/common/mod.rs"]
mod common;
use solver::{
    Grid, Masks, analyze, candidates, count_solutions, exercise, find_step_with_givens, solve,
};
use std::fmt::Write;

fn cases() -> String {
    let mut out = String::new();
    let mut record = |tech: u8, (givens, current, masks): (Grid, Grid, Masks)| {
        let n = count_solutions(&givens);
        let solution = solve(&givens);
        let legal = candidates(&current);
        let focus = find_step_with_givens(&givens, &current, &masks, tech);
        let status = analyze(&givens, &current, &masks, 4);
        writeln!(out,"{tech} {givens:?} {current:?} {masks:?} {n} {solution:?} {legal:?} {focus:?} {status:?}").unwrap();
    };
    for fields in common::records() {
        let tech = match fields[0] {
            "Hidden rectangle" => 19,
            "Hidden quadruple" => 17,
            "Hidden triple" => 12,
            "Jellyfish" => 22,
            "Naked triple" => 10,
            "Pointing tuple" => 4,
            "XY-Chain" => 31,
            "Y-Wing" => 14,
            _ => panic!("unknown fixture"),
        };
        record(
            tech,
            (
                common::grid(fields[1]),
                common::grid(fields[3]),
                common::masks(fields[4]),
            ),
        );
    }
    for tech in 0..31 {
        record(tech, exercise(tech));
    }
    out
}

fn main() {
    #[cfg(not(target_arch = "wasm32"))]
    print!("{}", cases());
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    // The test reader borrows this immutable buffer until it drops the module.
    thread_local! { static CASES:String=super::cases(); }

    #[unsafe(no_mangle)]
    pub extern "C" fn cases_ptr() -> *const u8 {
        CASES.with(|s| s.as_ptr())
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn cases_len() -> usize {
        CASES.with(String::len)
    }
}
