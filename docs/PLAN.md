# Driftway: Architecture & Implementation Plan

Companion to [`SPEC.md`](SPEC.md). The spec says **what** the game must do. This file says **how** we build it and in **which order**, and it lists the questions that need an answer from Vytautas. Every task below is a GitHub issue. The issues are the source of truth for status, and this file is the map.

- Decisions and open questions: issue #1
- Milestone epics: #2 (M0) … #9 (M7). Each epic has its tasks attached as sub-issues.
- Progress notes: [`PROGRESS.md`](PROGRESS.md), updated at the end of every milestone.

---

## 1. What the spec analysis turned up

I read the rules closely and ran a throwaway prototype (engine, BFS and "hardest start" search, about 150 lines of JS) on random boards built from a draft 17-tile catalogue. Five findings shape the plan.

### 1.1 Only layer-2 edge and overhang voxels ever collide

- A piece's layer-1 voxels never leave its own cell, because overhangs are layer-2 only. During a slide the moving piece only passes through its source cell and the empty cell, and neither holds another piece's layer-1 voxels. So **layer 1 can never collide**. That includes the hull, rocks, reeds, logs and trunks.
- A cell's **centre spot (1,1)** is two spots from every cell edge, and overhangs reach only one spot. So nothing can ever reach a centre voxel. That includes the mast and a centred birch canopy.
- This matches the spec ("low rocks pass underneath"). It does mean that, collision-wise, a tile is fully described by its **layer-2 voxels on the 8 edge spots and the 12 overhang spots**.

Consequences:

1. **Piece classes.** The solver groups pieces whose rotated collision-relevant voxel sets are equal. This is a strict superset of the spec's "same type and rotation are interchangeable". For example, every tile that has only low objects is one class. State spaces shrink and the solver gets faster. No rule changes.
2. **Catalogue design.** Gameplay variety comes only from layer-2 edge and overhang patterns. Low-only tiles are visual variety plus "teaching" tiles: they look like obstacles but never block.
3. **Art readability rule.** A prop's high part must visually cover *exactly* its layer-2 footprint. A wide canopy drawn over a 1-spot voxel would teach the wrong rule. This is enforced by the debug overlay (#32) and checked in review.
4. The engine still keeps the full 3-layer grid from the spec, so future boat types or rule changes stay possible.

### 1.2 The "hardest start" is far too hard for early packs

Prototype result for 30 random layouts, 18 of them solvable:

| Optimal moves at the hardest start | 15–19 | 20–24 | 25–29 | 30–34 | 35–39 | 40+ |
| --- | --- | --- | --- | --- | --- | --- |
| Layouts | 3 | 5 | 2 | 4 | 1 | 3 |

The top results were 58, 57 and 55 moves. **Pack 5 (30+) is easy to reach. Pack 1 (3–10) is never reached** by step 4 of the spec's generator as written. Proposal (asked in #1): choose the farthest reachable state *whose distance falls inside the pack's band*, breaking ties by trap score. BFS layers are contiguous, so any distance up to the maximum is available. Packs 4–5 keep the spec's "absolute hardest" rule.

### 1.3 Solver performance needs care

The largest component had about 152k states, and the naive prototype (string keys, `Map` of adjacency lists, occupancy rebuilt per state) took up to 1.7 s. The target is 300 ms in Node and 1 s on a phone. The plan for that:

- **Numeric state keys.** There are at most 9 classes plus empty, so a base-10 9-digit number is always below 2³² and fits a `Uint32`. The spec's 9-character string key stays as the public `stateKey()` used in tests and debugging. Both encodings are equivalent.
- **Visited and distance stored in an open-addressing hash table** on typed arrays, not a JS `Map` of objects.
- **Flat voxel arrays** (`Int8Array` of dx/dy/layer triples) per compiled piece. A `canSlide` fast path that only checks layer-2 voxels, with layer 1 skipped based on the proof above. The full check stays available behind a debug flag, and a test asserts that both agree.
- An **incremental occupancy grid**: clear and stamp one piece per move instead of rebuilding.
- At runtime, the solver runs in a **Web Worker**. A hint is a BFS from the current state with early exit at the first goal, and the per-level distance cache comes from the spec.

### 1.4 The trap score definition is circular

The spec defines trap as "dead ends or farther from the goal than the start". If the start is the farthest state, the second part is always empty. Proposal in #1: trap = 0.5 × (share of reachable states with ≤ 1 legal move) + 0.5 × (share of the start's first moves that lead away from the goal).

### 1.5 Naming conflict

The **repository is called `asteroid-escape`**, and the spec's own originality rules forbid that name in code and marketing. The GitHub Pages URL would also carry it. Rename the repo (for example to `driftway`) **before the first Pages deploy**. Task #15 covers this as an owner action. The Vite `base` comes from an env var, so a rename is a one-line change.

---

## 2. Gameplay design

### 2.1 Core loop

Open the app, tap Play (≤ 2 taps), land on the next unsolved level. Then: read the board, slide tiles, get a bump with a red flash when something tall is in the way, find a route for the boat to the river-mouth gate, and sail out. Stars are awarded and the Next button is the biggest one on screen.

### 2.2 The puzzle's "language"

- **Low (layer 1)** includes rocks, reeds, logs and lily pads. These never block. Visually they are squat, wide and grey or brown.
- **High (layer 2)** includes pine and willow canopies, leaning branches, and the boat's boom and sail. These block when they would share a spot. Visually they are tall and green or white, and they all sit in the same 1.1–2.2 height band so a canopy and the boom clearly share a height.
- **Overhang** means a branch, or the boom, pokes 1 spot over a neighbouring tile. This is the source of almost all of the puzzle's depth: the boom blocks vertical slides of neighbouring tiles, and leaning branches block slides past them.
- The **blocked-move flash** is the teacher. It always names the exact colliding voxels, and the x-ray toggle lets players check clearances themselves.

### 2.3 Draft piece catalogue (finalised in #24)

Voxels are at rotation 0. L1 = layer 1, L2 = layer 2. Overhang coordinates are −1 or 3.

| id | Looks like | L1 | L2 | Gameplay role |
| --- | --- | --- | --- | --- |
| `sloop` (boat) | sailboat, bow north | (1,0) (1,1) (1,2) | mast (1,1), boom (−1,1) (0,1) (2,1) (3,1) | the boom blocks neighbours |
| `open-water` | lily pads | – | – | free tile |
| `rock-pair` | two rocks | (0,0) (1,0) | – | teaches "low passes" |
| `reeds-edge` | reed line | (0,0) (0,1) (0,2) | – | low |
| `log-diag` | floating log | (0,0) (1,1) (2,2) | – | low |
| `birch-centre` | birch mid-tile | (1,1) | (1,1) | tall but unreachable: a decoy |
| `pine-corner` | pine NE | (2,0) | (2,0) | small blocker |
| `pine-edge` | pine mid-north | (1,0) | (1,0) | blocks the boom's vertical sweep |
| `pine-pair` | 2 pines | (0,0) (2,0) | (0,0) (2,0) | two corners |
| `birch-row` | birch wall S | (0,2) (1,2) (2,2) | (0,2) (1,2) (2,2) | wall |
| `reeds-pine` | reeds + pine | (0,2) (1,2) (2,2) | (2,2) | mixed low and high |
| `pine-cluster` | pine clump | (0,0) | (0,0) (1,0) (0,1) | corner blob |
| `pine-ne-lean` | leaning pine | (2,0) | (2,0) (1,0) (3,0) | first overhang |
| `willow-lean-e` | willow leaning E | (2,1) | (1,1) (2,0) (2,1) (2,2) (3,1) | big lean |
| `willow-lean-corner` | willow SE | (2,2) | (1,2) (2,1) (2,2) (3,2) (2,3) | double overhang |
| `willow-arch` | willow W | (0,1) | (0,0) (0,1) (0,2) (−1,1) | wall + lean |
| `branch-over` | long branch | (0,1) | (0,1) (1,1) (2,1) (3,1) | boom-like bar |
| `birch-split` | 2 birches leaning out | (0,1) (2,1) | (0,1) (2,1) (−1,1) (3,1) | double overhang |

That makes 17 obstacles plus the sloop, inside the spec's 14–18. Pack themes weight these: pack 1 is mostly low tiles with a pine or two, pack 2 is pines, pack 3 is willows and branches, pack 4 is mixed and dense, and pack 5 has no weighting.

### 2.4 Difficulty ramp

| Pack | Band (optimal) | Start selection | Catalogue weighting |
| --- | --- | --- | --- |
| 1 Still Water | 3–10 (tutorials 1–4 may be 2–5) | farthest state ≤ band max | low tiles ×4, pines ×1, no overhangs |
| 2 Pine Shore | 8–18 | farthest ≤ band max | pines ×3 |
| 3 Willow Bend | 14–26 | farthest ≤ band max | lean/overhang ×3 |
| 4 Reed Maze | 20–35 | hardest | mixed, fewer free tiles |
| 5 Storm Lake | 30+ | hardest | none, highest trap score |

Within a pack, levels are sorted by grade: optimal moves plus trap score.

### 2.5 Tutorial (p1-01 … p1-04)

These are produced by the generator with **constraint predicates** (`--require tutorial-1` and so on), so the rule "every level comes from the generator" still holds.

1. **p1-01**: optimal = 2, meaning one slide and then the exit. The boat is next to the gate cell. A hand icon animates the swipe.
2. **p1-02**: a tile sits in the gate cell, so the player has to use the empty cell to move it away.
3. **p1-03**: a low-only tile sits beside the boat and the solution slides it past the boom. Tip: "Low rocks pass under the boom."
4. **p1-04**: a pine-edge beside the boat, so the most obvious first move bumps. The hand icon points at that move, and on the bump the tip reads "Tall trees block the boom."

### 2.6 Scoring, hints, progression

These follow the spec: stars at ≤ optimal, ≤ ⌈1.5·optimal⌉, otherwise 1; undo and restart are free; hints are capped at 2 stars; a pack unlocks at 60% of the previous pack's stars. The open points about hint accrual, the "hinted" flag and how undo counts toward stars are in #1.

### 2.7 Input decisions (confirm in #1)

- **Exit move:** swipe or tap the boat toward the gate when it is in the gate cell, or press **Enter/Space** on the keyboard. Arrow keys keep the classic "move the tile opposite the empty cell" meaning, so they can't express the exit. If a tap on the boat is ambiguous (the exit and a slide are both legal), the exit wins.
- Gate `index` runs west→east on the N and S sides and north→south on the E and W sides.

---

## 3. Architecture

### 3.1 Module map and dependency rule

```text
            ┌──────────── game/ (controller, progress, ad policy) ────────────┐
            │                │                 │                 │           │
         engine/          render/             ui/            platform/    data/*.json
     (pure TS, no DOM)   (three.js)      (DOM screens)  (storage, ads, haptics, audio)
            ▲
     gen/ (Node CLI: generator, show, validate-levels)    tests/ e2e/
```

- `engine` imports nothing outside itself (zod is the only third-party dependency). It has its own `tsconfig.engine.json` **without the DOM lib**, so any DOM use fails to type-check.
- `render` and `ui` never import `engine` internals. They receive **snapshots** (`BoardSnapshot`, `GameSnapshot`) and send **intents** (`tryMove(cell, dir)`, `exit()`, `undo()`, `restart()`, `hint()`, `toggleXray()`).
- `game` is the only module that owns state.
- An ESLint `no-restricted-imports` / boundaries config enforces all of the above in CI (#11).

### 3.2 Engine API (src/engine)

```ts
// types.ts: the types from SPEC plus:
type Dir = 'N' | 'E' | 'S' | 'W';
type Move = { kind: 'slide'; cell: number; dir: Dir } | { kind: 'exit' };
type SlideResult = { ok: true } | { ok: false; k: 1 | 2 | 3; voxel: { x: number; y: number; layer: Layer }; otherPiece: number };

compileLevel(level, catalogue): CompiledLevel   // rotated flat voxels, class ids, gate cell/dir, start state
canSlide(cl, state, pieceIdx, dir): SlideResult // spec semantics, collision info for the bump
legalMoves(cl, state): Move[]                   // ≤ 4 slides + exit
apply(cl, state, move): BoardState              // never mutates
isExitLegal(cl, state): boolean
stateKey(cl, state): string                     // spec's 9-char key; numeric twin keyNum()
solve(cl, state): { optimal: number; path: Move[] } | null
analyse(cl, state): { distances, maxDist, goals, deadEnds, … } // generator/grading
stars(moves, optimal, hinted): 0 | 1 | 2 | 3
validateLevel(level, catalogue): ValidationError[]
```

### 3.3 Game controller (src/game)

A small state machine: `loading → playing ⇄ animating → exiting → complete`.

- It owns `CompiledLevel`, the current `BoardState`, the undo stack (an array of states), the move counter, the hinted flag and a **one-slot input queue**.
- `tryMove` → `canSlide`. A legal move → `view.playSlide()` and a push of the new state. An illegal one → `view.playBump(collision)` plus a knock sound and a haptic. The move counter doesn't change on a bump.
- Win → `progress.recordResult()` → `adPolicy.maybeInterstitial()` → the complete dialog.
- It is DOM-free and testable with fake `BoardView`, `Hud` and `Platform` objects.

### 3.4 Rendering (src/render)

- `scene.ts` holds the renderer, the lights (hemisphere plus directional with soft shadows) and quality tiers (shadow-map size, pixel ratio cap).
- `camera.ts` handles the 55° tilt, 20° yaw, portrait fit (the board covers about 90% of the width), the orbit at ±45° and the spring-back.
- `board.ts` builds the lake bed with the river-mouth cut at the gate and the tile plates (2.9 units), and maps cell to world position.
- `models/` holds the procedural props (merged geometry, shared materials, instancing). M3 uses height-correct boxes.
- `anim.ts` is a tiny tween system (no dependency) for slide, bump, flash, exit and celebration, and it respects reduced motion.
- `picking.ts` raycasts against the tile plates. `debug.ts` draws the voxel overlay (`?debug`), and the x-ray mode lives alongside it.

### 3.5 UI (src/ui)

Plain DOM and CSS over the canvas. A screen router keeps a **back stack**, which the Android back button uses later. Screens: title, packs, levels, play HUD, complete dialog, settings. All text goes through `i18n.t(key)` with `en.json` and `lt.json`.

### 3.6 Platform (src/platform)

`index.ts` exports `storage`, `ads`, `haptics`, `audio` and `iap` (a stub). It picks the web or native implementation through `Capacitor.isNativePlatform()`. The web `ads` is a no-op with a portal-SDK adapter slot. The native one is AdMob plus UMP. Audio uses WebAudio-synthesised effects with music and sfx buses, muted until the first tap.

### 3.7 Data pipeline

```text
pieces.json ──► npm run gen ──► data/levels/pN.json ──► npm run validate-levels (CI) ──► bundled into the app
                    │                                         ▲
                    └── npm run show -- p1-07 (ASCII review) ─┘
```

Levels are committed JSON, and each carries its `seed` so it can be rebuilt. CI re-solves every level on every push, which catches catalogue changes that silently break old levels.

### 3.8 Save data

`SaveV1` follows the spec: a zod schema plus `migrate()`, saved after each completed level or settings change. A corrupt save is backed up to `driftway.save.bak` and the game starts fresh. Storage is localStorage on web and `@capacitor/preferences` on Android, behind the same interface.

---

## 4. Implementation plan (issues)

Rules of the road for whoever implements (human or Claude):

1. Work milestone by milestone. **A milestone isn't done until its "Done when" criteria pass in CI.** Then update `docs/PROGRESS.md`.
2. One issue → one branch/PR → `Closes #N`. Keep PRs small, and every PR keeps CI green.
3. **Core rules are frozen.** If something there needs to change, stop and ask in #1.
4. Engine changes come with tests in the same PR.

| # | Milestone | Task |
| --- | --- | --- |
| 1 | – | Decisions & open questions for Vytautas |
| **2** | **M0** | **Epic: project setup** |
| 10 | M0 | Scaffold Vite + strict TS + folder layout |
| 11 | M0 | ESLint/Prettier + architecture boundary rules |
| 12 | M0 | Vitest setup |
| 13 | M0 | CI workflow (ci.yml) |
| 14 | M0 | GitHub Pages deploy workflow (pages.yml) |
| 15 | M0 | Owner: rename repo, enable Pages |
| **3** | **M1** | **Epic: engine** |
| 16 | M1 | Engine types + zod schemas |
| 17 | M1 | Rotation, level compilation, piece classes |
| 18 | M1 | Occupancy grid + `canSlide` with collision info |
| 19 | M1 | Moves: `legalMoves`, `apply`, exit/win, stars |
| 20 | M1 | Level semantic validator |
| 21 | M1 | Reversibility property test + engine benchmarks |
| **4** | **M2** | **Epic: solver, catalogue, generator** |
| 22 | M2 | BFS solver (numeric keys, path, distance analysis) |
| 23 | M2 | Text board printer `npm run show` |
| 24 | M2 | Piece catalogue v1 (17 obstacles + sloop) |
| 25 | M2 | Generator CLI: seeded sampling, rejection, solve |
| 26 | M2 | Generator: start selection, grading, dedupe, output |
| 27 | M2 | `validate-levels` script + CI step |
| 28 | M2 | Tutorial level constraints (p1-01…04) |
| 29 | M2 | Generate & review packs 1 and 2 |
| **5** | **M3** | **Epic: playable web prototype** |
| 30 | M3 | Game controller (state machine, undo, queue) |
| 31 | M3 | three.js scene, camera, board, placeholder props |
| 32 | M3 | Debug voxel overlay + x-ray mode |
| 33 | M3 | Input: swipe, tap, keyboard, orbit |
| 34 | M3 | Slide / bump / flash / exit animations |
| 35 | M3 | Screen router + minimal UI (levels, HUD, complete) |
| 36 | M3 | Solver Web Worker + hint display |
| 37 | M3 | Playwright smoke test |
| 38 | M3 | Deploy prototype + playtest round 1 |
| **6** | **M4** | **Epic: art, sound, feel** |
| 39 | M4 | Procedural low-poly models |
| 40 | M4 | Water shader, lake bed, lighting, shadows, quality tiers |
| 41 | M4 | Feel: wake, exit sequence, level-complete celebration |
| 42 | M4 | Audio: synthesised SFX + music, volume buses |
| 43 | M4 | Platform layer skeleton + web haptics |
| 44 | M4 | i18n (EN/LT) + Settings screen |
| 45 | M4 | Reduced motion |
| 46 | M4 | Tutorial tips system |
| 47 | M4 | Title screen + 2-tap Play flow |
| 48 | M4 | Performance pass + bundle budget in CI |
| **7** | **M5** | **Epic: progress and content** |
| 49 | M5 | Save system (zod, migrate, corruption recovery) |
| 50 | M5 | Stars, pack unlocks, pack & level select |
| 51 | M5 | Hint economy (start 3, daily, rewarded hook) |
| 52 | M5 | Generate & tune packs 3–5 (120 levels total) |
| **8** | **M6** | **Epic: Android** |
| 53 | M6 | Capacitor Android project |
| 54 | M6 | Native platform: storage, haptics, lifecycle |
| 55 | M6 | Android back button |
| 56 | M6 | Ads interface + AdMob + rewarded hints + IAP stub |
| 57 | M6 | UMP consent + privacy choices |
| 58 | M6 | Interstitial policy (pure + tested) |
| 59 | M6 | Signed release .aab + device test pass |
| **9** | **M7** | **Epic: release** |
| 60 | M7 | Privacy policy page |
| 61 | M7 | Store graphics, screenshots, listing text |
| 62 | M7 | Owner: name & IP clearance |
| 63 | M7 | Owner: Play Console, Data safety, testing tracks |
| 64 | M7 | Release checklist, crash/ANR check, web → Play link |
| 65 | – | Post-v1 backlog |

### Critical path

```text
#10 → #12 → #16 → #17 → #18 → #19 → #22 → #25 → #26 → #29 → #30/#31 → #33/#34/#35 → #37 → #38
```

Everything in M4 except tutorials and perf can run in parallel once #31 lands. M5's save and progress work (#49–#51) only needs #30 and #35. Owner actions (#15, #62, #63) have long lead times: start #62 early, and #63's closed test requires calendar time.

---

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| Solver too slow on phones (about 150k states) | Numeric keys, typed-array hash, layer-2 fast path, Web Worker, early-exit BFS for hints, benchmarks in CI (#21, #22) |
| Packs 1–3 can't hit their bands | Band-targeted start selection (#26, decision in #1) |
| Players misread heights | Visual footprint = collision footprint, x-ray, voxel flash, playtests (#32, #39, #38) |
| Bundle over 450 kB gzip | Import only the three.js pieces we use, no UI framework, size check in CI (#48) |
| AdMob/UMP plugin vs Capacitor version mismatch | Pin a compatible set in #53 before writing ad code |
| Name or IP issues | Repo rename now (#15), clearance before store (#62), no borrowed names anywhere |
| Google Play closed-test requirement delays launch | Start the closed test as soon as M6 is stable (#63) |
