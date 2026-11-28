# Driftway

A 3D sliding-tile puzzle (a sailboat escaping a forest lake) for web (GitHub Pages) and Android (Capacitor).

- **Spec (required behaviour):** [`docs/SPEC.md`](docs/SPEC.md). The Core rules and Engine sections are binding. Art and feel are direction.
- **Plan, architecture, task map:** [`docs/PLAN.md`](docs/PLAN.md)
- **Progress log:** [`docs/PROGRESS.md`](docs/PROGRESS.md), updated at the end of every milestone.
- **Tasks:** GitHub issues. Epics #2–#9 = milestones M0–M7, with tasks as sub-issues. Open questions: #1.

## Working rules

- Build in milestone order (M0 → M7). Don't start the next milestone until the current one's "Done when" passes in CI.
- One issue per PR. Reference it with `Closes #N`. Keep CI green.
- **Never change Core rules without asking Vytautas** (comment on #1).
- `src/engine` is pure TypeScript: no DOM, no three.js, no imports from other `src/` folders. `render/` and `ui/` talk to the game only through snapshots and intents.
- Originality: lake, sailboat and tree theme only. Never use "SmartGames", "Asteroid Escape" or similar names in code, UI, store text or marketing. Never copy booklet levels. All levels come from our generator.
- Engine changes ship with tests in the same PR.

## Commands

These are available once M0/M2 land; keep this list current.

```bash
npm run dev               # Vite dev server
npm test                  # Vitest (engine, solver, all levels)
npm run lint              # ESLint + boundary rules
npm run typecheck         # tsc for app + engine (engine has no DOM lib)
npm run gen -- --pack p2 --count 25 --seed 42   # generate a level pack
npm run show -- p1-07     # print a level as ASCII (add --solve for the solution)
npm run validate-levels   # schema + start collisions + solvable + optimal matches
npm run build             # static build to dist/
npm run e2e               # Playwright smoke test against the build
npx cap sync android      # copy the web build into the Android project
```
