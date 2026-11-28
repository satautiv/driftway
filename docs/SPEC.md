# Driftway — Game Design & Build Spec for Claude Code

Nov 28, 2026 · @Vytautas

## Overview

Driftway is a single-player 3D sliding-tile puzzle for web and Android. A small sailboat is stuck in a forest lake and has to sail out through a river mouth. The player slides square lake tiles around a 3×3 board until the boat has a clear path out.

- **Board:** 3×3 cells, 8 tiles, 1 empty cell. One tile carries the boat; the other 7 carry obstacles such as rocks, reeds, logs, pines and leaning willows.
- **The 3D twist:** obstacles have height. The boat's boom and sail stick out over neighbouring tiles at mast height, so a tall tree blocks it while a low rock passes underneath. Tree branches can also lean over a tile edge. A slide is legal only if nothing collides at any height during the whole slide.
- **Goal:** get the boat out through the river-mouth gate on the board's edge. Fewer moves earns more stars.
- **Platforms:** web first, deployed as a static site on GitHub Pages. Android second, from the same codebase wrapped with Capacitor. Ads pay for it (rewarded hints, a few interstitials).
- **Working title:** "Driftway". Check that the name is free in the Play Store and EUIPO/USPTO before launch, or pick another.

**How Claude Code should use this doc:** save it as `docs/SPEC.md` in the repo and put a short `CLAUDE.md` at the root that points to it. Build in the milestone order at the end. Each milestone has acceptance criteria; don't start the next one until they pass. Everything in the Core rules and Engine sections is required behaviour. Everything about art and feel is direction, so use judgement there.

## Originality and legal notes

Driftway is an original sliding-tile puzzle. Its theme, collision model, levels, art, sound and text are all our own. This is not legal advice. Talk to an IP lawyer before a paid or ad-funded launch.

Rules for Claude Code and for the project:

- **Own theme, own art.** Use a lake, a sailboat, trees and rocks. All 3D models are built from primitives in code or are original assets.
- **Own collision model.** Use the layer/voxel rules in this spec, and nothing measured or copied from any physical puzzle.
- **Own levels.** Every level comes from this project's generator (Engine section). Never transcribe levels from any published puzzle, not even "for testing".
- **No borrowed names.** Never use another puzzle product's or company's name in the app name, store listing, keywords, code or marketing, and never compare Driftway to other puzzle brands. The blocklist of names lives in `CLAUDE.md`.
- **Before launch:** trademark clearance for the app name, plus a patent and registered-design search, done by the owner (task #62). Those notes are kept outside this repo.

## Core rules

The game is a grid of voxels. A slide is legal only if the moving piece never shares a voxel with another piece at any point of the slide. Everything below is required behaviour.

### Board and coordinates

- The board has 3×3 **cells**, `col` 0–2 left to right and `row` 0–2 top to bottom (row 0 = north).
- Each cell is split into 3×3 **spots**, so the board is a 9×9 spot grid. Spot `x` = 3·col + dx, spot `y` = 3·row + dy, with dx and dy from 0 to 2.
- Each spot has 3 height **layers**:

| Layer | Name | Collides? | Example contents |
| --- | --- | --- | --- |
| 0 | Water / tile base | Never | Tile plate, lily pads, decals |
| 1 | Low | Yes | Boat hull, rocks, reeds, floating logs, tree trunks |
| 2 | High | Yes | Sail and boom, pine and willow canopies, leaning branches |

- A **voxel** is `(x, y, layer)`. Two pieces collide if they hold the same voxel at the same time.

### Pieces

- There are 9 cells, 8 pieces and exactly 1 empty cell. One piece is the **boat**; the other 7 are **obstacle tiles**.
- A piece is a set of voxels `(dx, dy, layer)` relative to its cell's top-left spot. Most voxels sit inside the cell (dx, dy from 0 to 2). **Overhang** voxels may reach 1 spot past the cell edge (dx or dy = −1 or 3) on **layer 1 or layer 2, never on layer 0**. The limit is 1 spot in each axis, so corner overhangs such as (−1, −1) are allowed. Layer-1 overhangs are low things reaching over a tile edge: the end of a floating log, a jetty plank, a fallen trunk. Layer-2 overhangs are high things: leaning branches, the boom.
- Pieces never rotate during play. A level sets each piece's rotation (0, 90, 180 or 270 degrees clockwise, around the cell centre) once, at setup.
- A tile can be empty on layers 1–2 (open water). That is a legal and useful piece.

### The boat (default "Sloop")

- Hull: layer 1 at (1,0), (1,1), (1,2), a 3-spot hull along the cell's centre column, bow at dy = 0.
- Mast and sail: layer 2 at (1,1).
- Boom: layer 2 at (−1,1), (0,1), (2,1), (3,1), so it overhangs 1 spot into the cells to the left and right.
- Effect: when the boat is not on the board edge, a tall object in the middle edge spot of a side neighbour blocks it. Sliding a tile up or down next to the boat sweeps that tile's near column under the boom, so any layer-2 voxel there blocks the slide. Low rocks pass under the boom freely. Low overhangs (layer 1) can hit the hull's bow and stern spots (1,0) and (1,2), but never the boom.
- Later boat types (canoe with no overhang for tutorials, a long schooner with a bowsprit) are just different voxel sets. Keep the boat data-driven.

### Moves

1. A **move** = one piece in a cell orthogonally next to the empty cell slides 1 cell (3 spots) into it.
2. Test offsets k = 1, 2, 3 spots along the slide direction. At each k, shift every voxel of the moving piece by k and check it against every voxel of every other piece. Any shared voxel means the move is illegal and nothing changes. Integer steps are enough: unit voxels moving on one axis can only overlap at an integer offset.
3. Overhangs reaching past the outer edge of the board are allowed. There is nothing out there.
4. Overhang voxels can sit above the empty cell. A piece sliding into that cell must not hit them.
5. One tile at a time, no lifting, no rotating, no diagonal moves.

### What can collide

These facts follow from the rules above. Tests check them, and the solver relies on them.

- **Layers never mix.** A layer-1 voxel can only hit a layer-1 voxel, and a layer-2 voxel can only hit a layer-2 voxel. So "low passes under high" always holds.
- **Every collision involves at least one overhang voxel**, either on the moving piece or on the piece it hits. In-cell voxels of two different pieces never meet, because a slide only passes through the moving piece's own cell and the empty cell.
- **The centre spot (1,1) of a cell can never be hit.** It is 2 spots from every cell edge, and overhangs reach only 1. Objects there (a mast, a centred birch) are scenery for collision purposes.

### Winning

- Each level has one **gate**: a side (N, E, S, W) and an index 0–2 along that side, such as `{ side: "E", index: 1 }`.
- The level is won when the boat is in the edge cell next to the gate and makes an extra slide of 3 spots out through it, passing the same swept-collision test as any move. That exit slide counts as a move.
- The boat's orientation doesn't matter for the exit. It can leave through a gate on any side, sideways included. The exit animation turns it bow-first once it is off the board.
- Score = number of moves. Stars: 3 if moves ≤ optimal, 2 if ≤ optimal × 1.5 (rounded up), 1 otherwise.

## Data model

All game data is plain JSON checked by TypeScript types and a runtime validator (zod). The engine never imports rendering code.

```ts
// src/engine/types.ts
export type Layer = 0 | 1 | 2;
export type Voxel = { dx: number; dy: number; layer: Layer }; // relative to cell top-left spot
export type Rotation = 0 | 90 | 180 | 270;               // clockwise
export type Side = 'N' | 'E' | 'S' | 'W';

// A reusable tile design from the catalogue (art + collision).
export interface PieceType {
  id: string;              // 'pine-corner', 'rock-pair', 'willow-lean-e', 'sloop'
  kind: 'boat' | 'obstacle';
  voxels: Voxel[];         // collision shape at rotation 0
  props: PropPlacement[];  // visual objects; not used by the engine
}
export interface PropPlacement {
  model: 'pine' | 'willow' | 'birch' | 'rock-s' | 'rock-l' | 'reeds' | 'log' | 'jetty' | 'lily' | 'sloop';
  dx: number; dy: number; // in spots, may be fractional for looks
  rot?: number;           // degrees, visual only
  scale?: number;
}

// One piece placed in a level.
export interface PiecePlacement { type: string; rot: Rotation; cell: number } // cell = row*3 + col

export interface Level {
  id: string;              // 'p1-07'
  pack: string;            // 'p1'
  pieces: PiecePlacement[]; // exactly 8, exactly one of kind 'boat'
  gate: { side: Side; index: 0 | 1 | 2 };
  optimal: number;         // min moves incl. exit; written by the solver
  seed?: number;           // generator seed, for reproducibility
}

// Runtime state: which piece index sits in each cell, -1 = empty.
export type BoardState = Int8Array; // length 9
```

Example obstacle type, a pine in the north-east corner of its tile with a branch leaning over the east edge:

```json
{
  "id": "pine-ne-lean",
  "kind": "obstacle",
  "voxels": [
    { "dx": 2, "dy": 0, "layer": 1 },
    { "dx": 2, "dy": 0, "layer": 2 },
    { "dx": 1, "dy": 0, "layer": 2 },
    { "dx": 3, "dy": 0, "layer": 2 }
  ],
  "props": [{ "model": "pine", "dx": 2, "dy": 0, "scale": 1.1 }]
}
```

Example level:

```json
{
  "id": "p1-07",
  "pack": "p1",
  "pieces": [
    { "type": "sloop", "rot": 0, "cell": 7 },
    { "type": "pine-ne-lean", "rot": 90, "cell": 0 },
    { "type": "rock-pair", "rot": 0, "cell": 1 },
    { "type": "open-water", "rot": 0, "cell": 2 },
    { "type": "reeds-edge", "rot": 180, "cell": 3 },
    { "type": "willow-lean-e", "rot": 0, "cell": 5 },
    { "type": "log-diag", "rot": 270, "cell": 6 },
    { "type": "birch-centre", "rot": 0, "cell": 8 }
  ],
  "gate": { "side": "N", "index": 1 },
  "optimal": 14,
  "seed": 99173
}
```

Rules for the data:

- The catalogue of piece types lives in `src/data/pieces.json`. Levels live in `src/data/levels/<pack>.json`.
- At load, rotate each piece's voxels once around the cell centre (1, 1) and cache the result. Rotating (dx, dy) by 90° clockwise gives (2 − dy, dx). That formula also handles overhangs correctly, since it maps −1 to 3 and 3 to −1.
- Pieces in the same **class** are **interchangeable**. The solver must treat them as identical when building state keys. The class rules:
  - The boat is always its own class.
  - An obstacle's class is its set of rotated voxels on layers 1–2, minus the centre spot (1,1), which can never be hit (see "What can collide"). Two placements with the same type and rotation therefore always share a class.
  - Optional, per level: a layer on which no piece in that level has an overhang is also left out of the class, because nothing on that layer can collide in that level.
- The validator rejects a level that has ≠ 8 pieces, ≠ 1 boat, a repeated cell, an overhang on layer 0, an overhang farther than 1 spot in either axis, or voxels that already collide in the starting layout.

## Engine

The engine is pure TypeScript with no DOM or three.js imports, so the game, the solver CLI, the level generator and the tests all share it.

### Occupancy and collision

- Keep a `Uint8Array` occupancy grid of 11×11×3 spots: the 9×9 board plus a 1-spot margin on every side for overhangs. Each entry holds the piece index + 1 (0 = free). Index = layer·121 + (y+1)·11 + (x+1).
- `canSlide(state, pieceIdx, dir)`: temporarily clear the moving piece from the grid. For k = 1..3, check each of its voxels shifted by k·dir. Stop at the first occupied entry and return \`{ ok: false, k, voxel, otherPiece }\`, which Rendering uses for the bump; otherwise return \`{ ok: true }\`. Then restore. Voxels that leave the 11×11 margin are free (they're past the board edge).
- `legalMoves(state)`: at most 4 candidates, the pieces next to the empty cell, plus the exit move when the boat is at the gate cell. Always run `canSlide` on each.
- `apply(state, move)` returns a new state. The engine never mutates state in place, which keeps undo simple: an undo history of `(stateKey, move)` entries. Undo applies the reverse of the last recorded move to the current board, which is always legal because moves are reversible.
- Performance target: `canSlide` under 2 µs. Its cost is at most 3 offsets × about 10 voxels.

### Solver

- Breadth-first search from the start state. A state is the content of the 9 cells. Its key is a 9-character string where each character is the **class** of the piece in that cell (interchangeable pieces share a class; see the class rules in Data model) and `.` marks the empty cell.
- The goal is any state where the exit move is legal. `optimal` = depth of that state + 1.
- Upper bound: 9! = 362,880 states with all pieces distinct, in practice far fewer. The full search must finish in under 300 ms in Node and under 1 s on a mid-range phone.
- The solver returns the move path too. Hints use it (Game flow section).
- Hint at runtime: run BFS from the player's *current* state and show the first move. Cache solved distances per level in memory.

### Level generator (offline CLI)

`npm run gen -- --pack p2 --count 30 --seed 42` writes `src/data/levels/p2.json`.

1. With a seeded PRNG (mulberry32), pick 7 obstacle types from the catalogue, weighted by the pack's theme and difficulty, plus the boat. Pick a random rotation for each, a random empty cell and a random gate.
2. Reject the layout if it has a collision at the start, if the boat can already exit in 1 move, or if the empty cell is next to nothing that can move.
3. Solve it. Reject it if it's unsolvable.
4. **Make it harder by walking backwards:** take the solved goal state, explore the full reachable graph, and choose as start the reachable state with the greatest distance from any goal state. This gives the hardest starting position for that set of tiles.
5. Grade it: `optimal` moves plus a "trap" score, the share of reachable states that are dead ends or farther from the goal than the start. Keep levels whose grade falls inside the pack's target band.
6. Remove near-duplicates: same multiset of piece types within one pack, or the same state key after mirroring.
7. Sort the pack by grade and write it. Every level gets its `seed` so it can be rebuilt.

Target bands (tune in playtests):

| Pack | Levels | Optimal moves | New idea introduced |
| --- | --- | --- | --- |
| 1 Still Water | 20 | 3–10 | Sliding, gate, open-water tiles |
| 2 Pine Shore | 25 | 8–18 | Tall trees vs the boom |
| 3 Willow Bend | 25 | 14–26 | Branches leaning over tile edges |
| 4 Reed Maze | 25 | 20–35 | Mixed low and high, dense boards |
| 5 Storm Lake | 25 | 30+ | Hardest generator output |

## Tech stack and architecture

One TypeScript codebase builds to a static web app for GitHub Pages and, through Capacitor, to an Android app. Use the current stable version of each tool and pin versions in `package.json`.

| Concern | Choice | Why |
| --- | --- | --- |
| Language / build | TypeScript (strict) + Vite | Fast dev server, static output |
| 3D rendering | three.js | Low-poly scene in WebGL, works in the Android WebView |
| UI screens | Plain DOM + CSS over the canvas | No framework needed for menus |
| Validation | zod | Level and save-file checks |
| Tests | Vitest (unit), Playwright (web smoke) | Engine and solver are pure functions |
| Android | Capacitor | Same build wrapped as a native app |
| Storage | `@capacitor/preferences`, localStorage on web | Progress and settings |
| Feel | `@capacitor/haptics` | Tap and bump feedback |
| Ads | `@capacitor-community/admob` (Android) | Rewarded + interstitial |
| Hosting | GitHub Pages via GitHub Actions | Free, already used for other projects |

Folder layout:

```text
driftway/
  CLAUDE.md                # short: points to docs/SPEC.md, lists commands
  docs/SPEC.md             # this document
  src/
    engine/                # pure logic, no DOM: types, rotate, collision, moves, solver
    gen/                   # level generator CLI (Node only)
    data/pieces.json       # piece catalogue
    data/levels/*.json     # generated packs
    render/                # three.js: scene, camera, models/, animations, picking
    ui/                    # DOM screens: menu, pack select, level select, HUD, dialogs
    platform/              # storage, ads, haptics, audio; web and native versions behind one interface
    game/                  # controller: connects engine state, render, ui, platform
    main.ts
  tests/                   # vitest: engine, solver, every level in data/
  e2e/                     # playwright smoke test
  android/                 # created by `npx cap add android`
  .github/workflows/       # ci.yml (test + build), pages.yml (deploy)
```

Architecture rules:

- **Dependencies point one way:** `game` uses `engine`, `render`, `ui` and `platform`. `engine` uses nothing. `render` and `ui` never touch engine internals; they get state snapshots and send intents (`tryMove(cell, dir)`, `undo()`, `hint()`).
- **The controller is the only owner of state.** Rendering shows what it's told. A failed move still triggers a "bump" animation, which the controller requests.
- **Platform interface:** `platform/index.ts` exports `storage`, `ads`, `haptics`, `audio`. It picks the native or web version at startup with `Capacitor.isNativePlatform()`.
- **Commands** (put them in `CLAUDE.md`): `npm run dev`, `npm test`, `npm run gen`, `npm run validate-levels`, `npm run build`, `npx cap sync android`.

## Rendering, input and feel

The player must be able to see heights at a glance. Whether the boom clears an object is the whole puzzle, so camera, scale and colour all serve that.

### Scene and camera

- World units: 1 spot = 1 unit, so the board is 9×9. Layer heights: tile plate top at y = 0, layer 1 objects up to 0.9, layer 2 objects from 1.1 to 2.2. The sail and boom sit at 1.3–1.6, so a canopy and a boom visibly share a height band.
- Perspective camera, tilted about 55° down, slightly rotated (about 20°) so trees don't hide what's behind them. Portrait framing on phones; the board fills about 90% of the width.
- A 2-finger drag (or right-drag on desktop) orbits the camera ±45° around the vertical axis, and it springs back to default on release. No zoom in v1.
- Optional "x-ray" toggle: draws layer-2 voxels as translucent outlines so players can check clearances. It also helps debugging.

### Art direction (procedural, no external models in v1)

- Low-poly, flat-shaded, a soft palette: teal water, sand-coloured tile edges, dark green pines, yellow-green willows, grey rocks, white sail with one accent stripe.
- Build every prop from three.js primitives in `render/models/` (cones and cylinders for pines, a sphere cluster and drooping strands for willows, dodecahedrons for rocks, a lathe hull, plane sails). Merge each prop's geometry, share materials, and use instancing for repeated props.
- Each tile is a rounded square plate 2.9 units wide (a 0.1 gap shows tile edges) with a gently animated water shader on top. Under it is a darker "lake bed" board with a carved river mouth at the gate.
- Lighting: one hemisphere light plus one directional light with soft shadows. Shadows show heights, so keep them on, at a 1024 shadow map on phones.
- Debug overlay (`?debug` in the URL): draws every collision voxel as a wireframe cube coloured by layer.

### Input

- **Swipe a tile** toward the empty cell to move it. A **tap** on a tile next to the empty cell also moves it. Both run the same `tryMove` intent.
- Use pointer events plus a raycast against the tile plates. Treat a drag as a swipe once it passes 12 px, and use the dominant axis.
- Desktop: arrow keys move the tile that sits on the opposite side of the empty cell, as in classic sliding puzzles. Z = undo, R = restart, H = hint.
- Ignore input while an animation runs, but queue 1 move so fast players don't feel lag.

### Animation and feedback

| Event | Animation | Sound / haptic |
| --- | --- | --- |
| Legal move | Tile slides in 140 ms, ease-out, with a small wake | Soft water slide, light tap |
| Blocked move | Tile moves to the first colliding offset minus 0.3, flashes the colliding voxels red, springs back (220 ms) | Wooden knock, medium tap |
| Exit | Sail fills, boat glides out through the gate over 900 ms (turning bow-first once off the board if it left sideways), camera follows a little | Wind + chime |
| Level complete | Stars pop in one by one, confetti of leaves | Short melody |
| Hint | First move's tile pulses with an arrow | Soft ping |

- The blocked-move flash is what teaches the rules, so it must name the exact voxels that collided. `canSlide` should return the collision (`{ k, voxel, otherPiece }`), not just false.
- Respect the device's reduced-motion setting: replace slides with 60 ms fades and skip confetti.
- Audio: short original sound effects only (record or synthesise them; no ripped samples). Music and sounds have separate volume settings, and both start muted on web until the first tap, as browsers require.

## Game flow and UI

The flow is short: open the app, tap Play, and you're on the next unsolved level within 2 taps.

### Screens

1. **Title:** logo over a slowly drifting lake scene. Buttons: Play (continues), Packs, Settings.
2. **Pack select:** 5 cards with name, colour theme, stars earned / max, and a lock state. A pack unlocks when you have 60% of the previous pack's stars.
3. **Level select:** a grid of numbered lily pads with 0–3 stars. The next unsolved level glows.
4. **Play:** board in the middle. Top HUD: back, level number, moves count, best. Bottom bar: Undo, Restart, Hint (shows hint count), X-ray toggle.
5. **Level complete:** stars, moves vs best, buttons for Next, Replay and Levels. Show an interstitial here only if the Monetization rules allow it.
6. **Settings:** music, sounds, haptics, reduced motion, language (English only in v1; Lithuanian and others later, #69, with all text already going through a translation layer), privacy choices (Android), reset progress (asks twice).

### Tutorial (pack 1, levels 1–4)

- Level 1: one move, then exit. A hand icon shows the swipe.
- Level 2: a tile blocks the gate. Teaches using the empty cell.
- Level 3: first low rock next to the boat. Teaches "low things pass under the boom".
- Level 4: first tall pine. Make the player hit a bump on purpose, with the red voxel flash and a one-line tip: "Tall trees block the boom."
- Tips are one line, appear once, and can be closed with a tap. No text walls.

### Hints, undo and restart

- Undo and restart are free and unlimited. **Undo takes the move back off the counter**, so the counter always shows the length of the current path from the start (= the depth of the undo stack). Restart resets it to 0. Stars still mean "you found a shortest path", and a player who explores with undo doesn't have to restart and replay to earn 3 stars.
- **Loops drop out.** After every move, look up the new position's state key in the undo history. If it is already there, cut the history back to that point. A tile swiped straight back counts as −1, and a longer loop (for example three moves that end where you started) disappears too. So the counter always equals the length of the current path **with no loops in it**. The board itself never jumps: identical tiles may have swapped places, so the current board is kept exactly as it is, and only the history is shortened.
- Hints: the player starts with 3. One more comes from each rewarded ad (Android) or every 24 hours (web and Android). A hint shows the next optimal move from the current position.
- Free daily hints are only given while the player has fewer than 3, so a week away still means coming back to 3. Hints from rewarded ads have no cap.
- Using a hint caps that solve at 2 stars, so 3 stars always means solved without help. Each level keeps its best stars and best move count across all attempts, so a later solve without hints can still earn 3 stars.

### Save data

```ts
interface SaveV1 {
  version: 1;
  levels: Record<string, { best: number; stars: 0 | 1 | 2 | 3; hinted: boolean }>;
  hints: number;
  lastFreeHintAt: number; // epoch ms
  settings: { music: number; sfx: number; haptics: boolean; reducedMotion: boolean | 'system'; lang: 'en' }; // more languages later; old saves stay valid
  privacy?: { adsConsent: 'granted' | 'denied' | 'unknown' };
}
```

- Save after every completed level and every settings change, never mid-level. One exception: when a hint is spent, the hint fields (`hints`, `lastFreeHintAt`) are saved immediately, so reloading can't refund it. Validate with zod on load. If the data is broken, keep a backup copy and start fresh instead of crashing.
- Add a `migrate()` step from the start so a future `SaveV2` can upgrade old saves.

## Monetization and platform

Ads are mostly opt-in: rewarded ads pay for hints, and interstitials are rare and never interrupt a puzzle. All ad code sits behind `platform/ads.ts`, so the web build and tests run with a no-op version.

### Android (AdMob)

- **Rewarded:** "Watch an ad for +1 hint" on the hint button when hints = 0, and in the level-complete dialog. Give the hint only in the reward callback.
- **Interstitial:** at most once every 3 completed levels and at least 4 minutes apart. Never in pack 1, never after a failed or abandoned level, never before the first rewarded offer has been seen.
- **No banners in v1.** They cover the board on small phones.
- **Consent:** the user is in the EEA, so ask for consent through Google's User Messaging Platform before loading any ad (the AdMob plugin exposes it). Show a "Privacy choices" entry in Settings. Without consent, request non-personalised ads.
- Use Google's test ad unit IDs in development. Real IDs come from environment variables at build time and are never committed.
- "Remove ads" in-app purchase: leave a stub in `platform/` for v1.1.

### Web

- v1 on GitHub Pages ships without ads, as a free demo that also serves as the playtest build.
- Later choices: (a) publish to a web games portal such as CrazyGames or Poki through their SDK, which brings its own ads and audience, or (b) Google's H5 Games Ads on your own domain, which needs approval. Make `platform/ads.ts` able to load a portal SDK adapter.

### Store listing (Google Play)

- Set the target age group to 13+ unless you decide to target children. A kids audience brings Google Play's Families policy, which limits which ad SDKs and ad types you may use. Check the current policy before you choose.
- You need a privacy policy URL (a page on GitHub Pages is fine), the Data safety form (AdMob collects device identifiers and usage data), a 512×512 icon, a 1024×500 feature graphic and at least 4 phone screenshots.
- Build with Android Studio from `android/` after `npx cap sync`, signed with an upload key that is kept outside the repo, as an App Bundle (.aab). Start in internal testing, then closed testing; new personal developer accounts must run a closed test before they can go to production.
- The listing text describes Driftway in its own words: lake, sailboat, trees, sliding tiles. No mention of other puzzle brands (see Originality).

## Testing and quality bar

The engine is the product, so it gets the most tests. CI (`ci.yml`) runs `npm test`, `npm run validate-levels` and `npm run build` on every push. A red CI blocks deploy.

### Engine unit tests (Vitest)

- **Rotation:** rotating 4 times returns the original voxels for every catalogue piece, overhangs included. Hand-written cases for 90° and 180°.
- **Collision, hand-built boards:** a low rock next to the boom allows the slide; a pine in the same spot blocks it. A tile sliding vertically past the boat's boom is blocked by a layer-2 voxel in its near column and allowed with only layer-1 voxels there. A branch overhanging the empty cell blocks a tile with a canopy at that spot. The boom past the board edge never blocks.
- **Low overhangs:** a log end overhanging the empty cell blocks a tile with a low rock at that spot, but not a tile with only a canopy there. A jetty plank beside the boat blocks the hull's bow or stern spot as the boat slides past.
- **Sweep:** a case where the final position is clear but an intermediate offset (k = 1 or 2) collides. It must be rejected.
- **What can collide:** for random states, every collision `canSlide` reports is between voxels on the same layer, and at least one of the two voxels is an overhang (property test). No reported collision is ever at a centre spot.
- **Reversibility:** for random states, every legal move's reverse is legal (property test, 10,000 runs). The generator relies on this.
- **Solver:** known small boards with hand-counted optimal solutions; the returned path replays to a win in exactly `optimal` moves.
- **Interchangeable pieces:** two identical tiles produce the same state key after swapping. Two different tile types with the same class voxels (for example, they differ only at the centre spot) also share a key.

### Level validation (`npm run validate-levels`)

For every level in `src/data/levels/`: it passes the schema, has no collision at the start, is solvable, and its stored `optimal` matches a fresh solve. Any mismatch fails CI. This also catches a catalogue change that silently breaks old levels.

### Web smoke test (Playwright)

Load the build, start level 1-1, play the known solution through keyboard input, and assert that the level-complete dialog appears with 3 stars.

### Performance and quality targets

| Metric | Target |
| --- | --- |
| Frame rate in play | 60 fps on a mid-range Android phone (about 3 years old); never below 45 |
| Cold start to title screen | under 2.5 s on that phone |
| Web bundle (gzip, excluding audio) | under 450 kB |
| Full BFS solve at runtime | under 1 s on that phone |
| Crash-free sessions | 99.5% or better in Play Console |

Manual checks before every release: portrait on 3 screen sizes, dark rooms (contrast), reduced motion, sound off by default on web, back button on Android goes back one screen and asks before quitting from the title screen.

## Milestones

Build in this order. Each milestone ends with a commit, green CI, and a short note in `docs/PROGRESS.md` saying what was done and what's open. Stop and ask Vytautas before changing anything in Core rules.

1. **M0 — Project setup.** Vite + TS strict, Vitest, ESLint/Prettier, folder layout, `CLAUDE.md`, CI workflow, GitHub Pages deploy of a blank page.
   - Done when: `npm test` and `npm run build` pass in CI and the Pages URL loads.
2. **M1 — Engine.** Types, catalogue loading, rotation, occupancy grid, `canSlide` with collision info, `legalMoves`, `apply`, win check.
   - Done when: every engine unit test in the Testing section passes, the solver tests excepted.
3. **M2 — Solver, catalogue and generator.** BFS solver with path, piece catalogue of 14–18 obstacle types plus the sloop (at least 3 of them with layer-1 overhangs, no corner overhangs in v1), generator CLI, `validate-levels`, pack 1 (20 levels) and pack 2 (25 levels) generated.
   - Done when: all levels validate in CI, pack 1 optimal moves run 3–10, and a text-mode board printer (`npm run show -- p1-07`) prints any level for review.
4. **M3 — Playable prototype (web).** three.js scene with simple boxes for props, debug voxel overlay, swipe/tap/keyboard input, slide and bump animations, undo, restart, win detection, level select.
   - Done when: pack 1 can be played start to finish in the browser on desktop and phone, and the Playwright smoke test passes. Deploy it to Pages for first playtests.
5. **M4 — Art, sound and feel.** Procedural low-poly props, water shader, shadows, exit and complete animations, sound effects, haptics, tutorial levels 1–4 with tips, settings, English text through a translation layer (other languages after v1).
   - Done when: performance targets hold on a mid-range phone browser, and reduced motion works.
6. **M5 — Progress and content.** Save data with migration, stars, pack unlocks, hints (free and daily), packs 3–5 generated and tuned from playtest notes.
   - Done when: 120 levels validate, and progress survives reload and corrupted-save tests.
7. **M6 — Android.** Capacitor wrapper, native storage and haptics, back-button handling, AdMob with test IDs, UMP consent flow, rewarded hints, interstitial rules.
   - Done when: a release .aab builds, runs on a real device, and the ad rules (frequency, never in pack 1) hold in a manual test pass.
8. **M7 — Release.** Privacy policy page, store graphics, Data safety form, internal then closed testing, crash and ANR check, production release.
   - Done when: the app is live and the web build links to the Play listing.

Keep for after v1: daily puzzle from a date seed, a level editor (the engine and validator already support it), new boat types, iOS through the same Capacitor project.
