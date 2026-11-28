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

Next: M0 (#2).
