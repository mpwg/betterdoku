<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# BetterDoku verification

## Local checks

Run `bun install --frozen-lockfile`, `bunx playwright install chromium webkit` and `bun run check` from a Git checkout. Regenerate the catalogue with `bun run puzzles` and the Wasm dependency notices with `bun scripts/notices.ts`. Check the generated files against the repository.

- Rust 1.101.0, Bun 1.5.0 and TypeScript 7.1.2 on macOS arm64. Cargo checked both native and wasm32-unknown-unknown. Bun reported no outdated dependencies and Cargo's dry-run update proposed no lock changes.
- The generator's quality test checks every shipped puzzle for uniqueness and exact grade and technique list. The pack reproduced byte for byte. The solver has its own [porting report](crates/solver/PORTING.md) covering eight captured upstream cases, 31 training cases, counterexamples and the native/Wasm comparison.
- A local byte comparison against the upstream license at `5f30aaa6da883b6a2aad02a754736a19df057f9d` matched. The Cargo source archive also contains the same file. The pinned digest is checked in `test/license.test.ts`. The browser tests reopen the Kermalis notice offline.
- Automated Chromium and WebKit checks exercise completed games, recovery, quarter hearts, an Endless transition, daily continuity, concurrency, 31 exercises in both engines, language switching, manual imports, clue export, the tutorial, cancelled gestures, rotation, keyboard play and offline resume.
- Update tests exercise a blocked save, interrupted downloads, two windows, an offline note and paid hint across a real application update and a separate app under the same origin. A local fixture stands in for the games shelf during link navigation.
- Manual browser checks covered a custom puzzle through completion, pause, starting another game, the two keypad layouts, hints, the build indicator and screen widths down to 320 CSS pixels.

## Performance sample

The Playwright run on an Apple M4 Pro at revision `106fba6212a9` recorded the values below. The worker repeatedly generated the same level-four batch to sustain load. This is a sample from the development cycle. Repeat `bun run e2e e2e/performance.spec.ts --workers=1` after building to measure the current checkout.

| Browser | CSS viewport | Offline start | p95 note toggle | Longest toggle | Within 100 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Chromium 161.0.8219.4 | 1366 × 840 | 47.1 ms | 32.2 ms | 180.4 ms | 99 of 100 |
| WebKit 27.2 | 375 × 740 | 53 ms | 31 ms | 33 ms | 100 of 100 |

The start timer runs from navigation in a new offline page until Note mode is active. The browser context was reused and its service worker could still be warm. Each move measurement runs from a trusted click through two animation frames with the expected visible text. The Chromium main JavaScript heap after forced garbage collection went from 2,609,788 bytes to 2,830,416 bytes across ten new games. WebKit exposed no comparable measure. This sample excludes physical touch latency and display scanout.

## Scoring checks

Count deductions by technique ID on the rated solution path. An elimination affecting several candidates is one deduction. Multiply each count by its weight in single precision, sum the products in double precision, convert the sum to single precision and add 1 in single precision. Round to one decimal place in double precision and store the result in single precision. An unrated puzzle has a factor of 1.

Multiply nonnegative base points by the factor and divide negative base points by it, both in single precision. Round the result to a whole point. Both rounding operations choose the even neighbor on exact ties. For example, two X-Wings add twice 0.225. The intermediate value is slightly above 1.45, so the factor is 1.5. This turns 995 points into 1,492 and −1,000 into −667.

The [game tests](crates/game/tests/play.rs) cover all 31 weights, repeated steps, decimal boundaries, penalties, time intervals, heart bonuses and final rounding. The [storage tests](test/storage.test.ts) cover upgrades and preservation of historical credit.

## Decisions and limits

- Grading uses the first toolbox that completes the puzzle in the documented technique order. Renaming digits preserves the source deduction path. A fresh tie-breaking search can choose another path.
- Heart modes charge a quarter heart on the first display of a new hint. A repeated explanation stays free. At zero hearts Arcade permits finishing, while Endless ends immediately. Daily credit follows the local date of the assigned puzzle.
- Physical iOS and Android devices, a browser process restarted entirely offline, installed home-screen behavior, actual device storage exhaustion, and a live public release still need separate verification. The local CI workflow has not run on a hosted runner. Before public distribution, publish the corresponding source at the revision linked in the build and check those URLs.
