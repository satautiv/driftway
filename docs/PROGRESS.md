# Progress

One entry per milestone: what was done, what's still open, links to issues and PRs.

## Planning: 2026-11-28

- The spec now lives in `docs/SPEC.md` (moved from `instructions.md`).
- The architecture and task plan is in `docs/PLAN.md`. It covers all milestones M0–M7 as GitHub issues #2–#65.
- A feasibility prototype (throwaway, not committed) showed three things:
  - Hardest-start optimal lengths for random boards run 15–58 moves.
  - Packs 1–3 therefore need band-targeted start selection.
  - BFS components reach about 150k states (181k after the layer-1 overhang change), so the solver needs typed-array/numeric-key optimisation.
- #1 items 1–3 are resolved: layer-1 overhangs are allowed, corner overhangs are allowed (unused in v1), and sideways exits are allowed. SPEC → Core rules has a new "What can collide" section with the class rules, and the validator rejects only layer-0 overhangs.
- #1: technical items (4–6, 10–13, 17) decided by Claude under delegation. Items 7–9 (undo, hints, best result) decided by Vytautas and written into SPEC. Item 15: the repo stays public with a neutral spec. Item 16: v1 is English only, and Lithuanian comes after launch (#69). Item 18: moves that return to a position in the undo history cut it back, so the counter is the loop-free path length. #1 is fully answered.

- The repo is renamed to `satautiv/driftway` (#15).

## M0, project setup: 2026-11-28 ✅ done

- PR #71 (merged): #10 scaffold, #11 lint and boundaries, #12 Vitest, #13 CI, #14 deploy job.
- Stack: Vite 8, TypeScript 6.0 (TS 7 is blocked by typescript-eslint), Vitest 5, ESLint 10, Node 26 LTS. The choices and reasons are in PLAN §3.9.
- Boundary rules are enforced by lint (`import-x/no-restricted-paths`) and by the engine's no-DOM tsconfig. `tests/boundaries.test.ts` proves that each rule fires.
- CI on `main` is green for lint, typecheck, test, validate-levels and build. A failing test turns it red (run 2, on the throwaway branch `claude/ci-red-check`; the session couldn't delete the branch).
- Vytautas enabled Pages (Source = GitHub Actions). CI run 5 (attempt 2) and run 8 (attempt 2, `main` @ 9408223) deployed successfully, so the blank page is live at https://satautiv.github.io/driftway/. #14, #15 and epic #2 are closed.
- Leftover branches `claude/ci-red-check` and `claude/m0-setup` can't be deleted from a cloud session (the git proxy only lets a session push its own branch). The fix is GitHub's "Automatically delete head branches" setting, or deleting them in the GitHub UI.

## M1, engine: 2026-11-28 ✅ done

- PR #74 (merged): #16 types, zod/mini schemas and loaders; #17 rotation, `compileLevel`, piece classes, state keys; #18 occupancy grid and swept `canSlide` with collision info.
- PR #75 (merged): #19 moves, exit check and stars; #20 level and catalogue validators; #21 property tests (10k runs each) and the `canSlide` benchmark.
- `src/engine` is pure TypeScript: `types`, `schema`, `load`, `errors`, `rotate`, `compile`, `keys`, `occupancy`, `collision`, `moves`, `score`, `validate`, all exported from `index.ts`. It type-checks under `tsconfig.engine.json` (no DOM lib, no ambient types), and zod is its only dependency.
- Every engine test in SPEC → Testing except the solver tests passes in CI on `main` (112 tests):
  - rotation
  - the hand-built collision boards (boom, low overhangs, board edge, margin, sweep at k = 1 and 2)
  - the "what can collide" property
  - reversibility
  - interchangeable-piece keys
  - fast path == full check
  - sound classes
  - no static collisions
- The property tests take about 4 s. A deliberate fast-path bug was caught by 2 properties.
- `canSlide` costs about 1.2 µs in CI and 0.6 µs in plain Node, against a 2 µs target. The fast path with a prebuilt grid costs 0.3 µs. The benchmark baseline and every M1 engine decision are in PLAN §3.10. CI now runs `npm run bench`, reported only.
- No Core rules changed and no new questions for #1.
- Open for M2:
  - Tests use the PLAN §2.3 draft catalogue (`tests/helpers/catalogue.ts`) until #24 ships `src/data/pieces.json`.
  - `validateCatalogue`'s "exactly 1 boat type" needs relaxing when a second boat type arrives.
  - The solver should call `slideOnGrid` with an incremental grid (PLAN §1.3).
- One slip: a commit in #74 was pushed with a Prettier warning that the local check missed (CI caught it, and the next commit fixed it). Checks are now run by exit code, not by grepping their output.

## M2, solver, catalogue and generator: 2026-11-28 ✅ done

- PR #77: #22 solver, #23 `show`, #24 catalogue, #25 + #26 generator, #27 `validate-levels`, #28 tutorial predicates, #29 packs 1–2.
- **Solver** (`src/engine/solver.ts`, `hash.ts`): `solve` (BFS with path), `analyse` (full component + multi-source goal BFS: distances, farthest states, dead ends, branching, blocked share), `hintMove`, `pathFrom`, `trapScore` and the per-level `cachedAnalysis` for runtime hints. A full analysis of the 181,440-state fixture takes **87 ms median in CI** (plain Node). The SPEC target is 300 ms, and `npm run perf` fails CI above it. Details and decisions are in PLAN §3.11.
- **Catalogue** (`src/data/pieces.json`): 18 obstacle types plus the sloop, 3 of them with low overhangs and none with corner overhangs. Two draft shapes were redrawn because they duplicated others under rotation. Tests now use the shipped catalogue.
- **Generator** (`npm run gen`): seeded sampling, the SPEC rejection rules, a target optimal per slot spread over the band, a seeded start choice, trap and grade (#1 item 5), mirror- and rotation-aware dedupe, tutorial predicates, and Prettier-formatted output. Every level rebuilds from its seed (tested), and regenerating p1 gives the committed file byte for byte (tested).
- **Content:** p1 *Still Water* has 20 levels: tutorials of 2, 4, 5 and 7 moves, then 16 levels of 3–10. p2 *Pine Shore* has 25 levels of 8–18. Both packs use pack seed 1. Histograms, piece usage and per-level seeds are in [`docs/levels-report.md`](levels-report.md). Every level was reviewed with `npm run show`. A first pass picked the highest-trap start, which put the gap in the centre in every level, so start choice is now seeded-random (PLAN §3.11).
- `validate-levels` runs in CI on all 45 levels, in under 0.1 s. Hand-editing one `optimal` turns it red with a table (level, rule, expected, actual).
- No Core rules changed and no new questions for #1.
- Open for M3 and later:
  - p1 is gentle by design: it has no obstacle overhangs, so low tiles all play alike, and 2–6% of slides are blocked. Tune both from playtests.
  - The trap score barely separates levels (most fall at 0.3–0.4). Consider a better difficulty measure in M5 before packs 3–5.
  - `validateCatalogue` still requires exactly 1 boat type.
  - `cachedAnalysis` is ready for hints. The Web Worker wrapper comes with hints (M5).

## M3, playable web prototype: 2026-11-28 ✅ done

- PR #78 (merged): #30 controller, #31 scene and placeholder props, #32 `?debug` overlay and x-ray, #33 input, #34 animations, #35 UI, #36 solver worker and hints, #37 Playwright smoke test. #38 (playtest round 1) stays open for Vytautas's notes.
- **Live:** https://satautiv.github.io/driftway/ plays packs 1 and 2 on desktop and phone. CI run 41 deployed `main` @ 0723853 after its Playwright job played that exact artifact under the `/driftway/` base path. This cloud container can't reach github.io (the proxy refuses it), so Claude hasn't opened the live URL itself. Swipe or tap a tile next to the empty square, and swipe or tap the boat out through the river mouth. On a keyboard: arrows, Enter = sail out, Z undo, R restart, H hint, X x-ray. A 2-finger drag or right-drag turns the view, and it springs back.
- **Controller** (`src/game/controller.ts`): the loop-free counter with Map-backed loop cuts that never move tiles, a one-slot input queue, and bump info naming both colliding voxels. Every loop has an even length (the gap walks a bipartite grid), so the #30 "3-move loop" is tested as 4- and 8-move loops.
- **View** (`src/render/`): placeholder boxes built from the collision voxels (low 0–0.45, high 1.1–2.2, boom 1.3–1.6), the sun on the camera side so tall things cast long visible shadows, a camera fitted between the HUD bars, picking that respects what's in front, swipes mapped through the camera yaw, and instanced debug and x-ray overlays.
- **UI** (`src/ui/`): a router with a browser-history back stack, lily-pad level select with pack tabs, the HUD (Moves / Goal / Best), a bottom bar, the complete dialog, and a `t()` string stub.
- **Hints** run in a module Web Worker. The biggest level (p2-06, 166k states) analyses in about 100 ms with no main-thread long task. Following hints from random boards always exits in exactly the optimal count (test).
- **Tests:** 191 Vitest tests, plus 10 Playwright tests in CI on the deployed artifact. They include all 20 pack-1 levels through Next by keyboard (desktop) and by taps (Pixel 7), p1-01 by swipes, a blocked move, and a hint → 2★.
- **Visual checks:** screenshots at 1280×800, 360×640 and 390×844 of level select, play, bump flash (`?anim=12`), x-ray, hint, `?debug` and the complete dialog. Five levels' debug voxels were checked against `npm run show`. Fixes that came from looking: lower low blocks, the sun moved to the camera side, and the hint arrow moved onto its tile.
- **Bundle:** 170 kB gzip plus the worker chunk (budget 450 kB; the CI check is #48).
- All decisions with reasons are in PLAN §3.12. No Core rules changed and no new questions for #1.
- **Slip:** commit d550c55 was pushed with a typecheck error (the e2e type import pulled the app into the Node tooling project). The next commit fixed it. Gates now run chained with `&&` before the commit, so a red check stops it.
- Open for M4 and later:
  - The playtest round (#38): heights on real phones, swipe feel, orbit, iPhone Safari, Firefox. Claude couldn't test real GPUs or browsers other than Chromium.
  - The fps readout in `?debug` shows 0 while the render loop sleeps.
  - Reduced motion only skips the travel (the fade is #45). The exit doesn't turn the boat bow-first yet (#41).
  - Progress is lost on reload (#49), and every level is open (#50).

Next: M4 (#6), art, sound and feel.
