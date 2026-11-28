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

## M0, project setup: 2026-11-28 (code done; waiting on Pages, #15)

- PR #71 (merged): #10 scaffold, #11 lint and boundaries, #12 Vitest, #13 CI, #14 deploy job.
- Stack: Vite 8, TypeScript 6.0 (TS 7 is blocked by typescript-eslint), Vitest 5, ESLint 10, Node 26 LTS. The choices and reasons are in PLAN §3.9.
- Boundary rules are enforced by lint (`import-x/no-restricted-paths`) and by the engine's no-DOM tsconfig. `tests/boundaries.test.ts` proves that each rule fires.
- CI on `main` is green for lint, typecheck, test, validate-levels and build. A failing test turns it red (run 2, on the throwaway branch `claude/ci-red-check`; the session couldn't delete the branch).
- **Open:** the Pages deploy fails with "Pages not enabled" (run 5). Vytautas needs to set Settings → Pages → Source = GitHub Actions and re-run the job (steps are in #15). After that, check https://satautiv.github.io/driftway/, tick #14, and close #14, #15 and epic #2.

Next: finish the open M0 item above, then M1 (#3).
