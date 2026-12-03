# Driftway: Architecture & Implementation Plan

Companion to [`SPEC.md`](SPEC.md). The spec says **what** the game must do. This file says **how** we build it and in **which order**, and it lists the questions that need an answer from Vytautas. Every task below is a GitHub issue. The issues are the source of truth for status, and this file is the map.

- Decisions and open questions: issue #1
- Milestone epics: #2 (M0) … #9 (M7). Each epic has its tasks attached as sub-issues.
- Progress notes: [`PROGRESS.md`](PROGRESS.md), updated at the end of every milestone.

---

## 1. What the spec analysis turned up

I read the rules closely and ran a throwaway prototype (engine, BFS and "hardest start" search, about 150 lines of JS) on random boards built from a draft 17-tile catalogue. Five findings shaped the plan. Vytautas has since resolved #1 items 1–3, and the spec was updated to match.

### 1.1 What can collide (decided, now in SPEC → Core rules)

My first analysis showed that, with overhangs on layer 2 only, layer 1 could never collide, which left the low/high idea mostly visual. **Vytautas's decision (#1 item 1):** overhangs are now allowed on **layer 1 too** (a floating log end, a jetty plank, a fallen trunk reaching over a tile edge). Only layer-0 overhangs are rejected. The facts that still hold are recorded in SPEC → "What can collide":

- **Layers never mix.** Layer 1 only hits layer 1, and layer 2 only hits layer 2, so "low passes under high" always holds.
- **Every collision involves at least one overhang voxel**, because a slide only passes through the moving piece's own cell and the empty cell.
- **The centre spot (1,1) can never be hit** (2 spots from every edge, and overhangs reach 1). Objects there are scenery.

Consequences:

1. **Piece classes (SPEC → Data model).** The boat is its own class. An obstacle's class is its rotated voxels on layers 1–2 minus the centre spot. Optionally, per level, a layer with no overhang anywhere in that level is left out too. For example, a level without low overhangs merges all low-only tiles into one class. This shrinks state spaces and speeds up the solver.
2. **Catalogue design.** Variety comes from edge and overhang patterns on *both* layers. Low tiles without overhangs now matter whenever a low overhang (a log end or a jetty) is nearby. Catalogue v1 has at least 3 layer-1 overhang tiles and no corner overhangs (corner overhangs are allowed by the validator, #1 item 2).
3. **Art readability rule.** A prop's visual must cover *exactly* its voxel footprint on each layer. Low overhangs must visibly poke over the tile edge at hull height, and tall parts must match their layer-2 voxels. This is enforced by the debug overlay (#32) and checked in review.
4. **Tests.** A property test checks that every collision `canSlide` reports is on matching layers, includes an overhang and is never at a centre spot (#21).

### 1.2 The "hardest start" is far too hard for early packs

Prototype result for 30 random layouts, 18 of them solvable:

| Optimal moves at the hardest start | 15–19 | 20–24 | 25–29 | 30–34 | 35–39 | 40+ |
| --- | --- | --- | --- | --- | --- | --- |
| Layouts | 3 | 5 | 2 | 4 | 1 | 3 |

The top results were 58, 57 and 55 moves. A re-run after the layer-1 overhang decision (18-tile catalogue from §2.3, new class rule) gave 22 of 30 solvable, with hardest starts of 15–56 moves (15–19: 3, 20–24: 4, 25–29: 5, 30–34: 1, 35–39: 3, 40+: 6). **Pack 5 (30+) is easy to reach. Pack 1 (3–10) is never reached** by step 4 of the spec's generator as written. Proposal (asked in #1): choose the farthest reachable state *whose distance falls inside the pack's band*, breaking ties by trap score. BFS layers are contiguous, so any distance up to the maximum is available. Packs 4–5 keep the spec's "absolute hardest" rule.

### 1.3 Solver performance needs care

The largest component had about 152k states in the first run, and **181,440 states (9!/2, the maximum possible) after the layer-1 overhang change**. The naive prototype (string keys, `Map` of adjacency lists, occupancy rebuilt per state) took up to 2.05 s. The target is 300 ms in Node and 1 s on a phone. The plan for that:

- **Numeric state keys.** There are at most 9 classes plus empty, so a base-10 9-digit number is always below 2³² and fits a `Uint32`. The spec's 9-character string key stays as the public `stateKey()` used in tests and debugging. Both encodings are equivalent.
- **Visited and distance stored in an open-addressing hash table** on typed arrays, not a JS `Map` of objects.
- **Flat voxel arrays** (`Int8Array` of dx/dy/layer triples) per compiled piece. A `canSlide` fast path that skips centre-spot voxels, and skips any layer that has no overhang in this level (§1.1). The full check stays available behind a debug flag, and a test asserts that both agree.
- An **incremental occupancy grid**: clear and stamp one piece per move instead of rebuilding.
- At runtime, the solver runs in a **Web Worker**. A hint is a BFS from the current state with early exit at the first goal, and the per-level distance cache comes from the spec.

### 1.4 The trap score definition is circular

The spec defines trap as "dead ends or farther from the goal than the start". If the start is the farthest state, the second part is always empty. Proposal in #1: trap = 0.5 × (share of reachable states with ≤ 1 legal move) + 0.5 × (share of the start's first moves that lead away from the goal).

### 1.5 Naming conflict

The repository's first name was a borrowed product name, which the spec's own originality rules forbid, and the GitHub Pages URL would have carried it. **Done:** Vytautas renamed it to `driftway` on 2026-11-28 (#15). The Vite `base` still comes from an env var, so any future rename is a one-line change.

---

## 2. Gameplay design

### 2.1 Core loop

Open the app, tap Play (≤ 2 taps), land on the next unsolved level. Then: read the board, slide tiles, get a bump with a red flash when something tall is in the way, find a route for the boat to the river-mouth gate, and sail out. Stars are awarded and the Next button is the biggest one on screen.

### 2.2 The puzzle's "language"

- **Low (layer 1)** includes the hull, rocks, reeds, logs, jetties and fallen trunks. Low things only ever block other low things. Visually they are squat and wide, in grey, brown or weathered wood. Lily pads are layer 0 and never block.
- **High (layer 2)** includes pine and willow canopies, leaning branches, and the boat's boom and sail. These block when they would share a spot. Visually they are tall and green or white, and they all sit in the same 1.1–2.2 height band so a canopy and the boom clearly share a height.
- **Overhang** means something pokes 1 spot over a neighbouring tile. High overhangs are branches and the boom. Low overhangs are log ends, jetty planks and fallen trunks. Every collision involves an overhang, so overhangs are where the puzzle's depth comes from. The boom blocks vertical slides of neighbouring tiles, leaning branches block tall things sliding past, and low overhangs catch the hull's bow or stern and low rocks.
- The **blocked-move flash** is the teacher. It always names the exact colliding voxels, and the x-ray toggle lets players check clearances themselves.

### 2.3 Piece catalogue v1 (`src/data/pieces.json`, #24)

The shipped catalogue. Voxels are at rotation 0. L1 = layer 1, L2 = layer 2. Overhang coordinates are −1 or 3.

| id | Looks like | L1 | L2 | Gameplay role |
| --- | --- | --- | --- | --- |
| `sloop` (boat) | sailboat, bow north | (1,0) (1,1) (1,2) | mast (1,1), boom (−1,1) (0,1) (2,1) (3,1) | the boom blocks neighbours |
| `open-water` | lily pads | – | – | free tile |
| `rock-pair` | two rocks | (0,0) (1,0) | – | low; teaches "low passes under high" |
| `reeds-edge` | reed line | (0,0) (0,1) (0,2) | – | low edge, caught by low overhangs |
| `log-diag` | floating log | (0,0) (1,1) (2,2) | – | low corners |
| `birch-centre` | birch mid-tile | (1,1) | (1,1) | scenery: the centre can't be hit |
| `pine-corner` | pine NE | (2,0) | (2,0) | small blocker |
| `pine-edge` | pine mid-north | (1,0) | (1,0) | blocks the boom's vertical sweep |
| `birch-row` | birch wall S | (0,2) (1,2) (2,2) | (0,2) (1,2) (2,2) | wall |
| `reeds-pine` | reeds + pine | (0,2) (1,2) (2,2) | (2,2) | mixed low and high |
| `pine-ne-lean` | leaning pine | (2,0) | (2,0) (1,0) (3,0) | first high overhang |
| `willow-lean-e` | willow leaning E | (2,1) | (1,1) (2,0) (2,1) (2,2) (3,1) | big lean |
| `willow-lean-corner` | willow SE | (2,2) | (1,2) (2,1) (2,2) (3,2) (2,3) | double overhang |
| `willow-arch` | willow W, two boughs drooping west | (0,1) | (0,0) (0,1) (0,2) (−1,0) (−1,2) | wall + a gap the boom fits through |
| `branch-over` | long branch | (0,1) | (0,1) (1,1) (2,1) (3,1) | boom-like bar |
| `birch-split` | 2 birches leaning out | (0,1) (2,1) | (0,1) (2,1) (−1,1) (3,1) | double overhang |
| `log-end` | floating log, end poking E | (0,1) (1,1) (2,1) **(3,1)** | – | **low overhang**: catches the hull and low rocks |
| `jetty-plank` | small jetty along the S edge, plank over it | (0,2) (1,2) (2,2) **(1,3)** | – | **low overhang** under the boom's height |
| `fallen-pine` | fallen trunk, root plate standing | **(−1,0)** (0,0) (1,0) (2,0) | (2,0) | **low overhang** + a high blocker |

That makes 18 obstacles plus the sloop, the spec's maximum. #24 changed two draft shapes because they duplicated others under rotation (the draft `willow-arch` was `willow-lean-e` at 180°, and the draft `jetty-plank` was `log-end` at 90°); a test now checks that no two types share a class in any rotation, apart from `birch-centre`, which is scenery and plays like open water. Each type carries `tags` for pack weighting (an optional field on top of the SPEC shape). Compared with the first draft, `pine-pair` and `pine-cluster` were dropped to make room for the 3 low-overhang tiles. `jetty-plank` needs a new visual-only `jetty` prop model, which has been added to SPEC → Data model. Pack themes weight these: pack 1 is mostly low tiles with a pine or two and no obstacle overhangs, pack 2 is pines, pack 3 is willows and branches, pack 4 introduces low overhangs on mixed, dense boards, and pack 5 has no weighting.

### 2.4 Difficulty ramp

| Pack | Band (optimal) | Start selection | Catalogue weighting |
| --- | --- | --- | --- |
| 1 Still Water | 3–10 (tutorials 1–4 may be 2–5) | farthest state ≤ band max | low tiles ×4, pines ×1, no overhangs |
| 2 Pine Shore | 8–18 | farthest ≤ band max | pines ×3 |
| 3 Willow Bend | 14–26 | farthest ≤ band max | lean/overhang ×3 |
| 4 Reed Maze | 20–35 | hardest | low overhangs ×3 (log end, jetty, fallen pine), mixed, fewer free tiles |
| 5 Storm Lake | 30+ | hardest | none, highest trap score |

Within a pack, levels are sorted by grade: optimal moves plus trap score.

### 2.5 Tutorial (p1-01 … p1-04)

These are produced by the generator with **constraint predicates** (`--require tutorial-1` and so on), so the rule "every level comes from the generator" still holds.

1. **p1-01**: optimal = 2, meaning one slide and then the exit. The boat is next to the gate cell. A hand icon animates the swipe.
2. **p1-02**: a tile sits in the gate cell, so the player has to use the empty cell to move it away.
3. **p1-03**: a low-only tile sits beside the boat and the solution slides it past the boom. Tip: "Low rocks pass under the boom."
4. **p1-04**: a pine-edge beside the boat, so the most obvious first move bumps. The hand icon points at that move, and on the bump the tip reads "Tall trees block the boom."

### 2.6 Scoring, hints, progression

These follow the spec: stars at ≤ optimal, ≤ ⌈1.5·optimal⌉, otherwise 1; undo and restart are free; hints are capped at 2 stars; a pack unlocks at 60% of the previous pack's stars. Decided by Vytautas (#1 items 7–9 and 18, now in SPEC): **undo takes the move back off the counter**, and **any move that returns to a position already in the undo history cuts the history back to that point**. The counter is therefore the current loop-free path length, and Restart resets it. Free daily hints only top up to 3, while rewarded hints have no cap. Each level keeps its best stars and best move count across all attempts.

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

Plain DOM and CSS over the canvas. A screen router keeps a **back stack**, which the Android back button uses later. Screens: title, packs, levels, play HUD, complete dialog, settings. All text goes through `i18n.t(key)` with `en.json`. v1 is English only, and Lithuanian comes after launch (#69, reviewed by Vytautas).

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

### 3.9 Tooling decisions (M0)

Picked by Claude under delegation, each with its reason:

- **Node 26 LTS** in `.nvmrc` (CI uses it); `engines` allows ≥ 22.12 because that is Vite 8's floor.
- **TypeScript 6.0**, not 7.0: typescript-eslint 8 supports only TS < 6.1. Revisit when it supports TS 7.
- **Four tsconfigs** on a shared `tsconfig.base.json`: app (DOM, `src/` minus `gen`), engine (`lib: ES2022`, `types: []`, so DOM or Node use fails), gen (engine + Node types, no DOM) and tooling (tests, configs). `npm run typecheck` runs all four.
- **Boundaries** via `eslint-plugin-import-x` `no-restricted-paths` (it resolves relative paths) plus `no-restricted-imports` for packages; `tests/boundaries.test.ts` proves each rule fires.
- **Vitest 5** benchmarks use the test-context `bench` fixture (`*.bench.ts`, run by `npm run bench`); the Vitest 4 `bench()` export is gone.
- **Deploy is a job inside `ci.yml`**, not a separate `pages.yml`: it `needs` every check job, runs only on pushes to `main`, and deploys the exact `dist/` that CI built with `VITE_BASE=/<repo>/`. One file, and a red CI can't deploy.
- **`404.html`** is a copy of `index.html`, written by a small Vite plugin, so `npm run build` output is identical locally and in CI.

### 3.10 Engine decisions (M1)

Picked by Claude under delegation, each with its reason:

- **zod 4 through `zod/mini`**: the engine ships in the web bundle, and mini is a fraction of the classic API's size. `load.ts` formats errors itself (`level p1-07: pieces[3].cell: …`).
- **A pack file is a plain JSON array of levels**: it's the simplest format, and each level already carries its `pack`.
- **`canSlide` treats the moving piece's own grid entries as free** instead of clearing and restoring them. The result is the same as SPEC's, it never writes to the grid, and a caller can pass a prebuilt grid (`opts.grid`). `slideOnGrid` is the core the solver will call.
- **Layer 0 is never stamped or checked**, and the fast path also drops it. SPEC says layer 0 never collides, so invalid data can't create a phantom layer-0 hit.
- **The fast path equals the full check only for real moves** (into the empty cell, or the exit). Skipped centre voxels could hit something in a slide into an occupied cell, but no move does that. The property test checks exactly the candidate moves.
- **State keys:** `B` = boat, `a`… = obstacle classes numbered by first appearance, `.` = empty. `keyNum` uses digit = class + 1 and 0 = empty, so it's always < 10⁹. The string is readable in test failures, and the number is the solver's key.
- **`CompiledLevel` is `Object.freeze`d**, except its typed arrays (`flat`, `fast`, `start`), which JS can't freeze. They are read-only by convention, `apply` always copies, and a test checks the start state is untouched.
- **`validateCatalogue` requires exactly 1 boat type** (issue #20). Relax it when a second boat type (canoe, schooner) is added.
- **`tryMove` returns `collision: null`** for a move that isn't a candidate at all, so the UI can tell "nothing to slide" from "blocked" (bump).
- **Test fixtures:** `tests/helpers/catalogue.ts` holds the §2.3 draft catalogue plus 2 corner-overhang test pieces until #24 ships `src/data/pieces.json`. `tests/helpers/board.ts` is the board DSL. The random-layout generator swaps any piece that would collide at the start for open water instead of filtering, so 10k runs need no rejection sampling.
- **`canSlide` benchmark baseline** (#21, 579 random candidate slides, Node 22, cloud container):

| Call | Plain Node (tsx) | `npm run bench` (Vitest) |
| --- | --- | --- |
| `canSlide`, builds the grid | 0.62 µs | 1.00 µs |
| `slideOnGrid`, fast path, prebuilt grid | 0.33 µs | 0.76 µs |
| `slideOnGrid`, full check, prebuilt grid | 0.41 µs | 0.84 µs |
| `legalMoves`, per state | 1.55 µs | 3.13 µs |

  The SPEC target is < 2 µs, so both columns meet it. Vitest's numbers run higher because its module runner wraps exports in getters (it prints a warning about this). The property tests take about 4 s locally against a 10 s budget.

### 3.11 Solver and generator decisions (M2)

Picked by Claude under delegation, each with its reason:

- **Solver = precomputed sweep tables + one shared grid** (`src/engine/solver.ts`). Per level, each piece × cell × direction gets the grid indices its fast-path voxels pass at k = 1…3. Expanding a state stamps 8 pieces, tests ≤ 4 slides plus the exit, then clears only what it stamped. *Why: it is `slideOnGrid`'s fast path with the loop bounds hoisted out, and a property test checks they agree on every candidate move.*
- **Child keys come from the parent key with two digit changes** (`key − d·10^(8−from) + d·10^(8−gap)`), stored in `KeyTable` (open addressing on `Uint32Array`, Fibonacci hashing, doubles at 50% load). *Why: no rescan and no string keys.*
- **`analyse` keeps the whole graph** (≤ 4 neighbours per node in an `Int32Array`) and runs the multi-source goal BFS on it. *Why: moves are reversible (#21), so the graph is undirected and the second BFS is pure array work.*
- **Measured** on the 181,440-state fixture (`tests/helpers/worst.ts`), full `analyse`: **87 ms median in CI with plain Node** (`npm run perf`, which fails CI at ≥ 300 ms), 68 ms in the Vitest bench, and 90–125 ms in the cloud container. `solve` stops at the first goal: < 1 ms there. All 45 committed levels validate in under 0.1 s.
- **Catalogue v1** is the §2.3 table. Two draft shapes were duplicates under rotation and were redrawn (`willow-arch`, `jetty-plank`). Each type has `tags` (an optional field on top of SPEC), and a pack weight is the product of its tag weights, with per-type overrides.
- **Start selection, band packs:** each band slot gets a **target optimal**, and the targets are spread evenly over the band. A start is picked at random (seeded) from the states at exactly that distance. *Why: "the farthest state ≤ band max" (#1 item 4) would make every pack-1 level 10 moves long. BFS layers are contiguous, so every target up to the component's maximum exists.* Packs 4–5 keep `hardest`.
- **No max-trap tie-break for the start.** *Why: the #1 item 5 trap formula rewards more first moves, so the highest-trap start always had the gap in the centre cell, and every level looked the same.* Trap and grade are still computed and stored as #1 defines them, and packs are sorted by grade.
- **Candidates per slot: 6**, keep the one with the highest `blockedShare`, the share of slides into the gap that collide. *Why: it prefers boards where the collision rules actually matter over boards that are pure sliding.*
- **Seeds:** layout seed = `hashSeed(hashSeed(packSeed, fnv(packId)), attempt)`. A level rebuilds from its `seed` + `optimal` (+ `tutorial.step`), and a test rebuilds every committed level. Pack seeds are recorded in `src/gen/packs.ts`: p1 = 1, p2 = 1.
- **Dedupe:** the same type multiset, or the same canonical signature over all 8 board symmetries (the mirrors from #26 plus the rotations). The signature compares class voxels, not type ids, so a mirrored tile that matches another type is still caught.
- **Tutorial predicates** (`src/gen/tutorials.ts`): (1) optimal 2, the boat slides into the gate cell and leaves the same way, ≤ 1 tall tile; (2) a tile in the gate cell, optimal 3–5; (3) the solution slides a low-only tile under a boom overhang, optimal 4–6; (4) the boat's slide toward the gate bumps a tall tile on layer 2, optimal 6–8, with `tutorial.bump` stored for the hand icon. Levels gain optional `grade`, `trap` and `tutorial` fields.
- **Pack files** are written through Prettier with the repo config (one piece per line), so `npm run lint` accepts them unchanged and regenerating gives no diff.

### 3.12 Prototype decisions (M3)

Picked by Claude under delegation, each with its reason:

- **`src/game/types.ts` declares its own plain types** (`Dir`, `BoardSnapshot`, `BumpInfo`, `TestHooks`, …) instead of re-exporting engine types. *Why: render/ui then never depend on the engine, even transitively, and e2e can import them without pulling in the app.*
- **The controller queues a closure, not a move** (one slot; `restart`, `undo` and `hint` queue too, `toggleXray` runs at once). *Why: every intent goes through the same "playing → run, animating → queue, else drop" rule.* Exception (#80): `restart` after a win reloads directly, so Replay works. See §3.13 for how overlapping runs share the slot.
- **Every loop is even-length.** The gap walks a grid, which is bipartite, so a position can't recur after an odd number of moves. The #30 "3-move loop" example is tested as 4- and 8-move loops (one of them only rotates identical water tiles).
- **Bump info carries the mover's voxel** (`moverVoxel` = hit spot − k·dir − cell origin) as well as the hit spot. *Why: the flash marks both voxels, and the mover's flash rides along with its tile.*
- **Placeholders are drawn from collision voxels, not props.** Low voxels are full-spot blocks 0–0.45, high voxels float at 1.1–2.2, a thin trunk joins them where a spot holds both, and the sloop has a hull, white mast, a 5-spot boom at 1.3–1.6 and a sail spanning it. *Why: what you see is exactly what collides. The first try (low blocks to 0.7, sun from behind) read as one height band in screenshots.*
- **The sun comes from the camera side (south-west), lower than the default.** *Why: shadows then fall up the screen, away from the viewer, and a tall thing's long shadow is the clearest height cue.*
- **Camera fit:** binary search on distance so the board's 3D box fits 92% of the width (portrait) or 86% (landscape) between the HUD bars, then `setViewOffset` centres it in the free band. The fit is measured at orbit 0, so orbiting doesn't make the board jump.
- **Picking raycasts the props first, then the board plane.** *Why: a player taps what they see, and a canopy can cover the tile behind it. Tests tap through `visiblePoint(cell)`, which finds an uncovered point of the tile.*
- **Swipe direction = the board direction whose on-screen vector best matches the drag**, which equals the dominant axis when the camera isn't yawed. *Why: with the 20° yaw (± orbit), screen axes and board axes differ.*
- **Overlays are one InstancedMesh each, with an alpha-map border texture** (opaque edges, faint fill). *Why: outlined translucent boxes in one draw call; the x-ray turns off depth testing to show through canopies.*
- **The hint arrow lies flat on the hinted tile, drawn over everything.** *Why: at canopy height it projected onto the neighbouring tile and pointed the player at the wrong piece.*
- **Hints run in a module Web Worker** (`solverWorker.ts`, Vite `?worker`) that analyses a level right after it loads and answers from the cached distances, or with an early-exit BFS if a hint comes first. Measured: the biggest component (p2-06, 165,936 states) analyses in about 100 ms in the container's headless Chromium, with **no main-thread long task** while it runs.
- **The HUD shows the optimal count as "Goal"** next to Moves and Best. *Why: playtesters need to know what 3★ takes; it's a UI choice, not economy.*
- **Progress is session-only** (`game/progress.ts`) until the save system (#49). Every level is open; unlocks are #50.
- **URL flags:** `?debug` (voxel overlay, spot grid, fps), `?test` (animations ×0.1, no reduced-motion detection, read-only `window.__driftway`), `?level=p1-05` (open a level directly), `?anim=10` (animations 10× slower, for checking frames by eye).
- **Playwright pinned to 1.63.0**, the version preinstalled in the cloud container, so local runs need no browser download. CI installs Chromium itself and plays the exact `dist` artifact it deploys, under the Pages base path.
- **The smoke test plays all of pack 1** through Next on a desktop (keyboard) and a phone profile (taps), not just p1-01. *Why: that is the M3 Done-when, and it costs about 30 s.*
- **Bundle:** 170 kB gzip for the app plus a separate worker chunk, against the 450 kB budget (the CI check is #48).

### 3.13 Review fixes (M4)

From a whole-repo code review (#80–#86). Picked by Claude under delegation, each with its reason:

- **Runs can overlap, and only an idle board takes the queued move** (#83). A hint waits on the worker with the status still `playing`, so a move can start a second run meanwhile. A run that ends while the board is animating leaves the slot alone. *Why: taking the slot is one synchronous read-and-clear, so exactly one run gets it in any interleaving, and no intent needs special handling.*
- **An exit finishes on its own epoch** (#81). The solve is recorded once the boat is out, even if the player left during the animation, but the `complete` status and event go only to the board that exited. Stars use the `hinted` flag from when the exit started.
- **A hint that arrives after the exit starts is dropped** (#82). *Why: it was never shown, so it gave no help (SPEC → Hints: 3★ means solved without help).*
- **Hint worker failures fall back to `LocalHints` on the main thread** (#84). A request the worker can't answer gets an `error` reply and is answered by the fallback. A worker `error` or `messageerror` terminates the worker and moves all pending and later hints to the fallback, which is built only on first use. The message handling lives in `solverHandler.ts` so Node tests can drive it. *Why: a hint must never hang, and the main-thread solver gives the same answer, just less smoothly.*
- **`compileLevel` requires exactly 8 pieces** (#85). *Why: the engine is a public API for tests and tools, and a full board makes the solver's empty-cell scan run forever.*
- **GPU resources: cached = shared, everything else is owned by its subtree** (#86). `mat()` colours and `box()` geometries carry `userData.shared`. `disposeTree` frees every other geometry and material. The exit fade frees the one-off originals it clones. `render/resources.ts` holds these helpers, and `window.__driftway.gpuMemory()` lets e2e check that the geometry count stays flat.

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
| 14 | M0 | GitHub Pages deploy (deploy job in ci.yml, §3.9) |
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
| 24 | M2 | Piece catalogue v1 (18 obstacles, ≥ 3 low overhangs, + sloop) |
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
| 44 | M4 | i18n framework (English) + Settings screen |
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
| 69 | – | Lithuanian translation (after v1) |

### Critical path

```text
#10 → #12 → #16 → #17 → #18 → #19 → #22 → #25 → #26 → #29 → #30/#31 → #33/#34/#35 → #37 → #38
```

Everything in M4 except tutorials and perf can run in parallel once #31 lands. M5's save and progress work (#49–#51) only needs #30 and #35. Owner actions (#15, #62, #63) have long lead times: start #62 early, and #63's closed test requires calendar time.

---

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| Solver too slow on phones (up to 181k states) | Numeric keys, typed-array hash, layer-2 fast path, Web Worker, early-exit BFS for hints, benchmarks in CI (#21, #22) |
| Packs 1–3 can't hit their bands | Band-targeted start selection (#26, decision in #1) |
| Players misread heights | Visual footprint = collision footprint, x-ray, voxel flash, playtests (#32, #39, #38) |
| Bundle over 450 kB gzip | Import only the three.js pieces we use, no UI framework, size check in CI (#48) |
| AdMob/UMP plugin vs Capacitor version mismatch | Pin a compatible set in #53 before writing ad code |
| Name or IP issues | Repo rename now (#15), clearance before store (#62), no borrowed names anywhere |
| Google Play closed-test requirement delays launch | Start the closed test as soon as M6 is stable (#63) |
