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

Next: M2 (#4), starting with the solver and the piece catalogue.
