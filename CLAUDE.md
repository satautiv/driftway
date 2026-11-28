# Driftway

A 3D sliding-tile puzzle (a sailboat escaping a forest lake) for web (GitHub Pages) and Android (Capacitor).

- **Spec (required behaviour):** [`docs/SPEC.md`](docs/SPEC.md). The Core rules and Engine sections are binding. Art and feel are direction.
- **Plan, architecture, task map:** [`docs/PLAN.md`](docs/PLAN.md)
- **Progress log:** [`docs/PROGRESS.md`](docs/PROGRESS.md), updated at the end of every milestone.
- **Live web build:** https://satautiv.github.io/driftway/ (deployed from `main` by `.github/workflows/ci.yml` once CI is green)
- **Tasks:** GitHub issues. Epics #2–#9 = milestones M0–M7, with tasks as sub-issues. Open questions: #1.

## Working rules

- Build in milestone order (M0 → M7). Don't start the next milestone until the current one's "Done when" passes in CI.
- One issue at a time. Keep CI green.
- **Never change Core rules without asking Vytautas** (comment on #1).
- **Decision ownership:** Vytautas isn't a game programmer and has asked Claude to make technical, engine, tooling, visual, audio and level-generation decisions itself. Pick the best option, record it in `docs/PLAN.md` (or the issue) with a one-line reason, and carry on without asking. Ask Vytautas only about:
  - Core rules
  - player-facing economy (stars, hints, ads)
  - money and accounts
  - legal and naming
  - anything only Vytautas can do (`owner-action`)
- `src/engine` is pure TypeScript: no DOM, no three.js, no imports from other `src/` folders. `render/` and `ui/` talk to the game only through snapshots and intents.
- Originality: lake, sailboat and tree theme only. Never use "SmartGames", "Asteroid Escape" or similar names in code, UI, store text or marketing. Never copy levels from any published puzzle. All levels come from our generator. Never write down what inspired the game, in the repo or in issues.
- Engine changes ship with tests in the same commit series.

## Git workflow (standing permission from Vytautas)

- Claude commits and pushes on its own, without asking. Use small, focused commits, one logical step each, and push after every commit so no work lives only in the container.
- Commit messages are imperative, with a subject of ≤ 72 chars, and reference the issue (`Refs #N`). Use `Closes #N` on the final commit of an issue, so it closes when the branch reaches `main`.
- Never commit secrets, keystores, `.env` files or real ad IDs. Never force-push or rewrite pushed history.
- Before each commit, run `npm run lint && npm run typecheck && npm test` (once M0 exists). Don't push red commits.
- **Merging to `main` is Claude's job** (standing permission from Vytautas). When an issue, or a coherent group of issues, is done:
  - open a PR from the working branch to `main`, list what it closes (`Closes #N`), and wait for CI to be green
  - merge it with a **merge commit**, not squash or rebase, so the working branch stays compatible for the next PR
  - never merge with red or pending CI, and never merge a branch that isn't Claude's own work
- After a merge, check that the Pages deploy succeeded (once #14 exists).
- **Branches:** Vytautas allows deleting branches that are merged or no longer needed. A cloud session's git proxy only lets it push, or delete, its _own_ branch, so other leftover branches are removed by GitHub's "Automatically delete head branches" setting or in the GitHub UI. Never delete `main` or a branch with unmerged work.

## Session handoff (context management)

Every task should be finishable by a fresh session that has only this repo and the GitHub issues, never earlier chat history.

- **Start of a task:** read this file, `docs/PROGRESS.md`, the issue and its epic, and only the spec/plan sections the issue references. Don't re-read whole files that aren't needed.
- **End of a task:** tick the acceptance boxes, comment on the issue (what was done, anything open), update `docs/PROGRESS.md` if a milestone moved, then commit and push. Only then is the task done.
- Decisions go into `docs/SPEC.md` / `docs/PLAN.md` / #1, not just into chat.
- Keep tool output small: use targeted reads and greps, and `head`/`tail` on long logs and test output.

## Commands

`cap sync` (M6) is not set up yet; the rest work now. Keep this list current.

```bash
npm run dev               # Vite dev server (URL flags: ?debug ?test ?level=p1-05 ?anim=10)
npm test                  # Vitest (engine, solver, all levels)
npm run test:watch        # Vitest in watch mode
npm run coverage          # Vitest with v8 coverage report (no threshold yet)
npm run bench             # Vitest benchmarks (tests/**/*.bench.ts), reported only
npm run perf              # solver gate: 181,440-state analyse < 300 ms (plain Node, fails CI)
npm run lint              # ESLint + boundary rules + Prettier check
npm run format            # Prettier write + ESLint --fix
npm run typecheck         # tsc for app, engine (no DOM), gen (Node) and tooling
npm run gen -- --pack p2 [--count 25] [--seed 42] [--require tutorial-3] [--dry-run]   # write a pack (default seed = the one in src/gen/packs.ts)
npm run show -- p1-07     # print a level as text (--solve, --steps, --file path.json)
npm run validate-levels   # schema + start collisions + solvable + optimal matches
npm run measure           # catalogue stats: random layouts per pack weighting
npm run report            # write docs/levels-report.md from the committed packs
npm run build             # static build to dist/
npm run e2e               # Playwright smoke test against dist/ (run npm run build first)
npx cap sync android      # copy the web build into the Android project
```
