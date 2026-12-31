<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# BetterDoku

[Play BetterDoku](https://games.gehri.xyz/betterdoku/)

BetterDoku is a German and English single-player Sudoku game. Pick a square, check the intersecting houses and enter a digit or record a deduction. Use the bulb to reveal a technique, its pattern and finally a concrete move. A hint never makes a move for you.

## Run locally

Use a Git checkout with rustup, Bun 1.5.0 and a current Node runtime for the Playwright CLI. The Rust pin and Wasm target are in `rust-toolchain.toml`. Bun is pinned in `mise.toml`. With mise, prefix the Bun commands with `mise exec --` if needed.

```sh
rustup show active-toolchain
bun install --frozen-lockfile
bun run dev
```

Open [the local game](http://127.0.0.1:4173/betterdoku/). For a different port, use `PORT=4275 bun run dev`. The app is designed for the exact path `/betterdoku/`. Storage belongs to the browser profile and origin, including the port. Wait for the offline indicator before disconnecting. A private window or clearing site data can discard progress.

## Play

- Click the wordmark or **New game** for the menu. Switch between unfinished puzzles in **Open games**. The first run opens a beginner puzzle.
- Select a clue to focus a digit. Use the arrow keys to navigate, 1–9 to enter digits, S/N/M/X to switch tools and Z to undo. Escape clears a selection. Drag across cells to edit several notes together.
- Each of the five difficulty levels has a classic, assisted and arcade daily puzzle. A daily belongs to its original local date even after midnight. Only the first win in each mode on that date extends its streak.
- Arcade and Endless start with three hearts. A mistake costs one heart. A new hint costs one quarter. Zero breaks the Arcade streak or ends the Endless run. An Endless win restores a quarter heart.
- Practice covers 31 techniques. A success without help grants three credits. In play, a won puzzle grants one per listed technique except those used for hints. Recovery forfeits that round's technique credits. Three credits mark a technique learned.
- The score factor starts at 1. Each deduction in the puzzle's rated solution adds its [technique weight](crates/game/src/score.rs), including repeats. The factor rounds to one decimal place. A positive score is multiplied by it and a negative score is divided by it. The difficulty label adds no bonus.
- Enter custom clues in the grid or paste 81 digits, using zeros or dots for blanks. The export action copies just the givens.

## Source and verification

```sh
bunx playwright install chromium webkit
bun run check
```

On Linux, use `bunx playwright install --with-deps chromium webkit` to install browser dependencies where needed. The complete check covers Rust formatting and Clippy on native and Wasm targets, strict TypeScript, SPDX, Rust and Bun tests, the bundled release-mode application and Playwright. Browser tests start their own server on port 4197. See [verification](VERIFICATION.md) for measurements and outstanding device tests.

| Directory | Role |
| --- | --- |
| [crates/solver](crates/solver) | Standalone Rust deductions, counting, exercise fixtures and [reference comparison](crates/solver/PORTING.md) |
| [crates/game](crates/game) | Rules, reversible changes, scoring, heart costs, validation and learning credit |
| [crates/generator](crates/generator) | Seeded clue removal and logical grading |
| [crates/wasm](crates/wasm) | Owned per-instance buffer with a JSON request and response for each operation |
| [web](web) | TypeScript browser code, PWA, worker, responsive CSS, puzzle catalogue and fonts |
| [scripts](scripts) | Bun build, local preview, SPDX check and dependency notices |

Run `bun run puzzles` to regenerate the checked-in catalogue from deterministic seeds. Catalogue format v2 uses the 81-digit string as the puzzle ID, the first fully successful level and one technique ID per deduction in solution order. The application version and content hash identify the catalogue build. There are 64 puzzles per level, 320 total. The worker searches up to 192 additional seeds per refill, pausing when the page is hidden. Digit renaming preserves a valid deduction path and allows familiar structures to recur. Classic daily disables smart keys, focus, completion indicators, automatic notes and automatic block completion.

The browser stores a schema-2 profile in IndexedDB. Upgrading a schema-0 or schema-1 profile rebuilds solution paths from the saved givens and updates saved round scores. Previous Endless round totals, statistics, daily streaks and learning credits are preserved. A single transaction commits the round, its undo history, completed dates and statistics with a checked revision. A stale tab must load the newer state. Unknown schemas and corrupt data are left intact. The UI uses teal for actions and entered digits, pale mint for peers and amber for the selected square. Circled and crossed notes remain distinguishable without color.

## Release and licenses

TypeScript is the only authored scripting language in the repository. Bun emits browser bundles in the ignored build directory. Rust compiles to WebAssembly. A development build shows its Git revision. For release builds, set `RELEASE_TAG` to `v` plus the package version and `SOURCE_REVISION` to the full checked-out commit. The resulting tree is `dist/betterdoku/`. Use a clean build directory for distribution.

Stable tags trigger a serialized release check. CI archives the tested site under `betterdoku/`. Run `bun scripts/release.ts` to validate the current asset set. For the first release, upload those files through the Cloudflare Workers static assets API for the `betterdoku` Worker. Use the rules in [cloudflare](cloudflare/) with HTML handling and fallback handling set to `none`. For subsequent releases also retain the preceding verified versioned assets. Use `bun scripts/release.ts --verify` to compare the live site to the tested build. Check the game in both languages before updating the catalogue. The public path and IndexedDB profile are compatibility commitments. Preserve installed games and migrate saves on upgrades.

Original BetterDoku contributions use [AGPL-3.0-or-later](LICENSE). The solver includes a **modified port** of parts of Kermalis/SudokuSolver. The [unaltered upstream license](crates/solver/LICENSE-Kermalis.md) applies to that upstream material. Keep both licenses, [attribution](NOTICE.md), dependency notices and the Inter license with the relevant distributions. The in-game settings expose local copies and a source link. Before public distribution, make corresponding source and build instructions accessible at the exact linked revision. The project requires neither C# nor .NET to play, build or check the recorded cases.
