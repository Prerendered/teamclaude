# teamclaude

A versioned repo of Claude Code agents, skills, and artifact templates that installs into any project with one command — turning Claude Code into a senior software team that takes a project from intake (greenfield) or a codebase survey (brownfield) to merged code. You approve the plan, pick the stack, and test each finished feature; the team does the rest.

## Install

Ask Claude Code to follow these steps. They work for a new project or one already underway, and for a private repo, as long as `gh` is signed in.

1. Clone to a temp folder outside the project, at a release tag (`--dry-run` needs `v4.0` or later):
   ```bash
   gh repo clone Prerendered/teamclaude <temp> -- --depth 1 --branch <tag>
   ```
2. Check the project: clean git state and no agents running. On an `update`, also no cards in flight.
3. From the project's root, preview the install, show the result, and get confirmation:
   ```bash
   node <temp>/bin/cli.mjs <init|update> --dry-run
   ```
4. Run the same command without `--dry-run`: `init` for a new install, `update` for an existing one. If `.claude/` exists with no teamclaude install, `init` refuses; stop and ask before using `--force`.
5. Work on a branch and open a PR. The Overseer `CLAUDE.md` replaces the project's own, so merge anything still needed from `CLAUDE.md.bak`.
6. Delete the temp clone.

The clone never touches your project; only the installer writes to it. Anything it replaces or removes that differs from the new version is first copied to `.teamclaude-backup/<timestamp>/` (gitignored), and a changed `CLAUDE.md` also to `CLAUDE.md.bak`.

The install lays the team into `./.claude/` (with two hooks in `settings.json`), `CLAUDE.md`, and `team/`.
`team/` is the team's local working state (plan, boards, reports, story plans, and `log.jsonl`, the run's append-only trace) and is added
to `.gitignore` so it never reaches your remote — pass `--track-team` to commit it.
`.worktrees/` (one checkout per story in flight) is always ignored.
The **stack is chosen at the Tech gate** (the architect researches options, you pick), so no flags are needed.

| Flag | Meaning |
|---|---|
| `--stack <name>` | Optional. The stack is normally chosen at the Tech gate — pass this only to lock the app framework up front (the architect still researches the other use cases). Scaffolded stacks: `next-convex`, `tauri`, `expo`, `extension` (keeps only the matching scaffold skill). Any other name (`unity`, `react-spa`, …) installs without a scaffold. Omit to keep all scaffolds and let the Tech gate pick. |
| `--repertoire <url>` | Optional. Git URL of a cross-project [repertoire](#repertoire-cross-project-memory) repo. When set, the team consults past projects at intake and saves this one at wrap. Omit to disable. |
| `--track-team` | Optional. Commit `team/` with the project instead of gitignoring it. Recorded in `team/state.md`, so `update` keeps it. |
| `--force` | `init` only. Reinstall over an existing `.claude/` directory. |
| `--dry-run` | List what would be added, replaced, removed, and backed up. Writes nothing. |

**Updating** an existing install replaces the template's agents, skills, hooks, and
`CLAUDE.md` (with the backups above), adds the team's hooks to `.claude/settings.json`,
and seeds any new `team/` stubs. Everything else in `settings.json`, your own
agents/skills/hooks, and existing `team/` artifacts stay untouched. The bash installer's
equivalent is `--update`.

What the next session does after an update:

- **From 4.0.1 or older:** in `team/architecture.md` `## Tests` it splits `full:` into
  `code:` and `browser:`. If a workflow or script of your own is the merge check, it files a
  small card that gives it the same split. Until that merges, every card still runs all the
  browser tests. Open plans get their unwritten browser tests moved to the feature's end, and
  the ones already written stay.
- **From 4.0.0 or older:** with [finished screens](#finished-screens-claude-design) in the
  repo, it asks whether to build from them. In `team/architecture.md` `## Tests` it renames
  `everything:` to `shared:` and adds a `smoke:` line. If the glossary is a table with a
  Banned column, its words are now checked, so new code that uses one fails the standards
  check. Without a CI workflow, a merge script of your own should call
  `run-tests.mjs --merge-check` (`CLAUDE.md`, Story loop step 7), or it can't skip code that
  already passed.
- **From before 4.0:** it also adds that `## Tests` block. Check that your merge check runs
  every code test, because agents no longer do.

**Other ways to install**

```bash
# bunx (npx works identically); pin a release with a ref, e.g. github:Prerendered/teamclaude#v4.0
bunx github:Prerendered/teamclaude init

# curl one-liner — public repos only
curl -sL https://raw.githubusercontent.com/Prerendered/teamclaude/main/install.sh | bash

# clone and run — no network hop
git clone https://github.com/Prerendered/teamclaude.git
cd <your-project>
node ../teamclaude/bin/cli.mjs init
#   or the bash installer: bash ../teamclaude/install.sh --local
```

> **Private repo:** `bunx`/`npx` fetch through your git auth (SSH key, or a token via
> `gh`), so this works once your GitHub access is set up. `raw.githubusercontent.com`
> won't serve private content, so the `curl | bash` one-liner is public-only.

The bash installer (`install.sh -h`) additionally takes `--version <tag>` and `--local`.
It copies `agents/`, `skills/`, and `hooks/` into `./.claude/`, the Overseer `CLAUDE.md` into the
repo root, seeds `team/` stubs (never clobbering existing project state), and stamps the
installed version into `team/state.md`.

## How it works

```
ENTRY
  greenfield ─► INTAKE (main thread Q&A) ──────────────► writes plan.md
       finished screens? ─► designer lists them and their conflicts ─► you settle them
  brownfield ─► ONBOARDING ─► scout ─► architecture.md + map.md
                            └─► change plan ──────────► writes plan.md
   │
   ▼
══ GATE 1: User approves plan ══
   │
   ├─► architect ──► research: tech-options.md (per use case: ★ + 5 alternatives)
   ├══ TECH GATE: User picks the stack ══
   ├─► architect ──► architecture.md + scaffold (the one direct commit to main)
   ├─► cicd ──────► repo, CI, branch protection, auto-merge
   ├─► designer ──► design.md + tokens            (UI stacks)
   └─► seer ──────► board.md: features in delivery order, stories per feature
   │
   ▼
DELIVERY LOOP — one feature at a time (open critical/high bug first)
   │
   │  feature start: planner writes every story's plan at once (opus/fable),
   │  then one contract PR lands the feature's new types and constants
   │  then every READY story (Needs merged, no shared files) runs at once, up to wip: 4
   │  per story, in its own bootstrapped worktree (env + deps) on branch us-<n>-<slug>
   ├► dev ‖ tester ─ in parallel from the plan: dev builds, tester writes the tests
   │              │  (dev runs standards check, lint, typecheck + the few tests on its files)
   │              └ QUESTION: technical → planner on fable · feature → User
   ├► tester ─── runs every code test related to the change, records the result + commit
   ├► Overseer ─ opens the PR
   ├► reviewer ─ one review (opus), posted on the PR: tester's recorded run, test
   │             quality, criteria, plan, standards, design (+ security if sensitive)
   └► auto-merge on green CI (every code test + a short smoke set) ─► story Done
   │                 any FAIL ─► back to dev (escalate after 2)
   │
   ▼  every story of the feature merged
FEATURE ACCEPTANCE
   ├► reviewer + security ─ feature mode (opus) on the cumulative diff
   ├► verifier ──────────── runs the real app, drives it via MCP, reads logs/console/network,
   │                        puts each drawn screen beside the built one
   ├► tester ────────────── writes the feature's browser tests as whole journeys
   ├► full run ──────────── every code test and every browser test, once; fixes, then once more
   ├► User tests the feature ─► findings → bug-board ─► Accepted
   └► scribe ─ docs PR
   │
   ▼  next feature … last feature Accepted
PROJECT WRAP (if a repertoire is configured)
   └► archivist ─ distils the project → entry pushed to the repertoire repo
```

The main Claude Code session is the **Overseer** — the only process that dispatches agents. Agents communicate through artifacts in `team/`, never messages. Every session starts by reconciling worktrees, open PRs and a green main against the boards — `state.md` is a hint, git and GitHub are the truth. Each worktree is bootstrapped by a committed `scripts/bootstrap-worktree.sh` the architect writes from `## Local setup`. Recurring findings become one-line rules in `team/lessons.md`, read by every builder and reviewer on the next card, and promoted into the standards when they outgrow the project. A new feature raised mid-project goes through plan mode (Claude asks, you confirm) before anything changes, and your approval of that plan is its Gate 1.

`team/board.md` starts with a Features table (Building → Testing → Accepted), then stories
in sections — In Progress, In Review, Backlog, Done — so live work is at the top and history
sinks to the bottom. Bugs go on a separate `team/bug-board.md` (In Progress, Open, Fixed)
with a severity and a one-line repro. An Open critical/high bug is fixed before the next
story; medium/low are worked before the feature's acceptance. Each bug is fixed test-first:
tester writes a failing regression test, dev makes it pass.

**Which tests run when.** A browser test clicks through the built app. Every other test is a
code test.

1. **While a card is built:** the code tests its change can reach.
2. **Each card's merge check:** every code test, plus `smoke:`, a few browser tests under two
   minutes that show the app still starts and opens its main screens.
3. **The end of a feature:** every code test and every browser test, before you test it. The
   feature's own browser tests are written then too, as journeys through the whole feature
   and not one per story. What the run finds is fixed together, then it runs once more.

The merge check is skipped when the same files already passed it, also when a session
starts. In step 1 the tester runs every related code test, old ones included, and records the
result against that exact code (`run-tests.mjs` in the standards skill). The reviewer
reads that result, judges the tests themselves, and reruns only if the code changed since.
The dev runs lint, typecheck and the few tests on the files it touched. Lint and typecheck
always go first and stop the run when they fail, so a small slip never costs a test run.
When a story changes what old tests expect, the planner lists those files, the tester updates
them, and the dev's run leaves only them out until then.

A change to shared code (database, contracts, common components, config)
runs the code tests of everything that imports it. The commands and the links that imports
don't show live in `team/architecture.md` `## Tests`.

What this gives up: a card can merge with a fault that only a browser shows, and you learn of
it at the end of the feature, when several cards could have caused it. The tester then
narrows it down by running that one test on the feature's merges. If the end run keeps
finding more than a few such faults, add one halfway through the feature
([DESIGN.md](DESIGN.md)).

**Property tests.** For a rule that must never break (an invariant, a round trip, an action
that can run twice), a library searches for an input that breaks it. The planner names the
rule, and the tester writes the test and searches 5,000 random inputs once. The suite then
repeats 100 fixed inputs, so it stays fast and never fails at random. Most stories need none.

**Flaky tests.** A test that fails and then passes on the same code is treated as a bug.
Nobody reruns it to green, skips it, or adds a sleep, and the test recorder reports such a
pass as FLAKY. It gets a high bug card, and the tester finds the cause. With no cause
found, the test is deleted with a written reason and a card for what it covered; one that
guards an invariant is replaced, never just deleted.

**Hooks** (`.claude/hooks/`, need Node 18 or later on the PATH). `guard-git.mjs` blocks git and gh
commands that can't be undone (`reset --hard`, `clean -f`, forced pushes, dropped stashes)
or that skip the merge check (`--no-verify`, `--admin`, a push to main). `check-stop.mjs`
sends a builder back, three times at most, when it finishes without a passing test run on
its code; it reads the recorded result and runs no tests. Both read text, so treat them as
a safety net and not a security boundary. To run a blocked command yourself, use a normal
terminal. To turn hooks off, set `"disableAllHooks": true` in `.claude/settings.json`.

**End-to-end verification** (`e2e-verification` skill) runs in three layers:
1. **Flow and browser tests**: flow tests replay what a user does through the real logic
   and storage without a browser, with every story. Browser tests (Playwright) do it in the
   built app, as whole journeys, once per feature.
2. **Runtime observation**, at feature acceptance: the `verifier` agent runs the real app
   and drives it, reading logs, console, network, and state. The verifier acts through
   Playwright and observes through Chrome DevTools attached to the same browser (Node
   ^20.19, ^22.12, or 23+); what it had to drive by hand comes back as a coverage gap the
   tester turns into a test. On UI stacks it also grades each screen against
   `design.md` on four criteria. Every runtime component has a log source recorded in
   `architecture.md` `## Verification`.
3. **Game test bridge**, for game/mod projects: a dev-only bridge inside the game plus an
   MCP wrapper (`restart_game`, `deploy_build`, `load_test_save`, state probes, setup
   commands, logs), so a relaunch-and-set-up loop is one call. The scaffold ships in the
   skill; each project fills in its loader hooks, probes, and commands.

Project MCP servers live in a committed `.mcp.json`, pinned to exact versions — they ship
with the tests.

**Code standards** (`standards` skill) are split: a core every stack follows — naming from a per-project
glossary (one name per concept, so parallel agents agree), why-not-what comments with the usual
AI habits banned (changelog notes, ticket references, commented-out code), a one-line file header,
design principles, git — plus one file per language (`typescript`, `csharp`, `rust`) with its
casing, error model, and short ✗/✓ examples. Every rule a linter or compiler can check is enforced
by config in CI; the prose covers only what review must catch.

**Standards check** (`check-standards.mjs` in the same skill, needs Node). It covers the
rules a linter doesn't know: banned glossary words in names, types and constants outside
their home folder, new folders without a README, files with no purpose line, components over
150 lines, comments that name a card or a `team/` file, tests beside their source, and TODOs
with no owner. It takes under a second, runs before lint in every recorded test run, and
blocks the merge in CI. Only what a branch adds counts, so an existing project starts clean:
`--all` lists what it already holds. CI can't check names, because the glossary stays on your
machine. A rule that would often be wrong was left out and stays with the reviewer: magic
numbers, vague names, C# classes, Rust structs, and whether a design is good. Where your
project differs on purpose, list the path, the rules and the reason in
`.claude/standards-exceptions.json`; updates never touch that file:

```json
[{ "path": "src/components/ui/", "rules": ["length"], "why": "copied from a component library" }]
```

**Project layout** (standards, same for every stack): `src/` holds `features/<domain>/`, `lib/`, `types/<domain>` and `constants/<domain>` — every type and constant has one home, and a feature’s new ones land first in a small contract PR so parallel stories never collide. `tests/` at the root mirrors `src/` path for path, with `tests/flows/` for flow tests and `tests/tools/` for test tooling (MCP servers, the game bridge). Logs are never written to disk. Every folder carries a short README and the root README has a Project structure section, so a new dev or a fresh Claude session can find their way without `team/`.

**GitHub conventions.** One branch per ticket (`us-<n>-<slug>`, `b<n>-<slug>`). A PR title is
only the card ID (`US-123`); everything else goes in the PR body: the story title, a short
summary, the criteria checklist. Commits are `<type>: <description>`, and the Overseer sets
that as the subject of the single squash commit on main when it merges.
Everything is authored under your own git/gh identity with no AI attribution lines, so
reviews are posted as PR comments (GitHub won't let an author approve their own PR) and
green CI is the merge gate. A private repo on GitHub Free has no branch protection or
auto-merge; the team detects that and runs in manual merge mode, where the Overseer
waits for green CI and an up-to-date branch before it squash-merges.

The Overseer's rules are in `CLAUDE.md`. The parts a project needs once (Intake,
Onboarding, Finished screens, Setup) are in the `project-setup` skill, and
`CLAUDE.md` says when to read them.

After Gate 1 and the Tech gate the team runs autonomously. It comes back to you to test each finished
feature, for feature questions (behavior, criteria, scope), for review loops past 2, for a
security review that returns no verdict, and for destructive actions.

## Finished screens (Claude Design)

When you have already designed the screens, the team builds those screens, and not its own
reading of a brief. Nothing changes for a project without them.

1. On claude.ai, open the design and choose **Share → Export → .zip** (it can be under More
   formats). The standalone Claude Design site closed on 14 December 2026: a project that
   wasn't moved into Claude has **Download project** on the Artifacts page instead.
2. Extract it into `design/` in your project. On Windows: right-click the .zip, **Extract All**.
3. Tell Claude Code that the screens are there. In a new project, intake asks.

The designer then lists every screen in `team/design.md` and compares it with the plan. You get
one round of questions: where a drawing and a decision disagree, and which screens the plan
doesn't cover. After that each card names its screens (`[S3]`), and:

| Step | Who | With the drawing |
|---|---|---|
| Colors, type, spacing, parts | designer | takes them from the drawing |
| Story | seer | names the screens; every screen in scope has a story |
| Plan | planner | lists each element, its words and states |
| Build | dev | opens the drawn screen, not a summary of it |
| Review | reviewer | checks the code against the list and the drawing |
| Before your test | verifier | puts the drawn and built screens side by side |

Where a drawing disagrees with one of your decisions or an acceptance criterion, you are asked,
and no agent departs from a drawing by itself. A written brief never overrides a drawing. A
screen you didn't draw follows the nearest drawn one, and is listed for you at the feature test.

Changed the design? Export it again over the same folder and say so: only the screens that
changed are compared and planned again. The folder is committed, so in a public repo the
design is public too.

## Agent roster

| Agent | reads | writes | never |
|---|---|---|---|
| `seer` | plan.md, architecture.md (glossary), design.md (screens), board.md (append mode), board-conventions | board.md (features + stories) | writes code; plans implementation |
| `planner` | story, architecture.md, map.md, lessons.md, design.md, drawn screens, the code, scout brief, e2e-verification, standards | plans/US-<n>.md (plan + Amendments) | writes code; changes criteria or scope; answers feature questions |
| `architect` | plan.md (constraints, invariants), state.md, repertoire entries, web research, stack skill, reference-library, tech-options.md + e2e-verification (design) | tech-options.md (research), architecture.md + scaffold incl. `.mcp.json` and `scripts/bootstrap-worktree.sh` (design) | implements features; lists tech that breaks the plan; picks the stack for the User |
| `scout` | existing codebase, codebase-survey, standards | architecture.md, map.md, recon briefs | writes code; invents structure the code lacks |
| `dev` | one story or bug card, its plan, drawn screens + design.md, architecture.md, lessons.md, standards | code + commits on the story branch | touches team/; edits files outside the plan; decides what the plan leaves closed; writes tests |
| `refactor` | refactor card, target code, architecture.md, map.md, lessons.md, refactor-catalog, standards | refactored code on a branch | changes behavior; adds features; edits tests; refactors untested code |
| `reviewer` | diff, plan, drawn screens, lessons.md, criteria, test-report.md, standards, architecture.md | review-report.md, PR review comment, bug cards (feature mode) | implements fixes; approves its own PR on GitHub |
| `security` | PR diff / feature diff, security-standards, architecture.md | security-report.md, PR review comment | implements fixes; passes without a dep check |
| `designer` | plan.md, drawn screens, architecture.md, board.md (index mode), design-system, existing UI | design.md, token config | redesigns a drawn screen; settles a conflict with the plan; writes business logic; ships a token without rationale |
| `tester` | story criteria, bug card, or coverage gap, plan test list, lessons.md, code, standards, board-conventions, e2e-verification | tests/ + commits on the story branch, test-report.md, bug-board.md cards | fixes code; deletes failing tests (a flaky one only with no cause found and a written reason); writes to board.md |
| `verifier` | feature criteria, tests/flows/, architecture.md ## Verification, e2e-verification, `.mcp.json` servers, design.md + design-system + drawn screens (UI) | verify-report.md, bug-board.md cards | fixes code; passes a leg nothing exercised |
| `scribe` | merged code, architecture.md, board.md, plan.md | README.md, docs/ on a docs PR | changes code; documents unbuilt features; links into team/ |
| `cicd` | plan.md, architecture.md (stack), gh-workflows skill | .github/, branch protection, merge settings | touches application code |
| `archivist` | team/ artifacts, state.md, log.jsonl, lessons.md, repertoire skill | entry + ToC pushed to the repertoire repo | pushes to the project repo; includes secrets in an entry |

## Brownfield: dropped into an existing project

Install into a repo that already has code and, on the next session, the Overseer
detects existing source with no `team/` state and runs **Onboarding** instead of
Intake:

1. `scout` surveys the codebase and reverse-engineers `team/architecture.md` plus a
   `team/map.md` (entry points, modules, conventions in force, danger zones),
   filing standards drift as candidate refactor cards.
2. You confirm the map, then state what you want changed. The Overseer writes a
   *change plan* against the existing system.
3. After Gate 1, `seer` builds a board mixing **feature** and **refactor** cards.
   Refactor cards run through the `refactor` agent — behavior-preserving, with the
   same test suite green before and after (characterization tests come from
   `tester` first when coverage is missing).

During the loop, `scout` (brief mode) gives any builder focused recon on unfamiliar
code without dumping the whole repo into context.

## Repertoire: cross-project memory

Install with `--repertoire <url>` (e.g. `https://github.com/Prerendered/projects-repertoire.git`)
and every project feeds a shared library of past work, so the next one starts from
precedent instead of zero.

- **At wrap** (after push to main), `archivist` distils the finished project — its
  stack, decisions, patterns that worked, and pitfalls from the review/test/security
  reports — into an entry and, once you approve, pushes it to the repertoire repo.
- **At intake**, when a `repertoire:` is configured the Overseer raw-fetches the ToC
  (`raw.githubusercontent.com`, no clone) and notes up to 2 matching past projects.
  The architect's research lists each one's tech as a candidate at the Tech gate,
  with its recorded pitfalls in the cons. Precedent is a candidate, never law — you
  pick, and the choice lands in the Decisions block.

The repertoire is a plain git repo you own:

```
Projects/
├── README.md            ToC — | Project | Category | Stack | Tags | One-liner | Date |
└── <Category>/          e.g. Food/
    └── <project>/       e.g. meal-planner/
        └── README.md    the project entry
```

Tags on the ToC row are the match surface, so a single fetch finds precedent without
opening any entry. Entries never contain secrets — variable names only.

## Versioning

Releases are annotated git tags (`v1.0`, `v1.1`, …). Every consuming project pins one — the installed tag is stamped into `team/state.md`, and re-running the installer with that tag reproduces identical files.

**Major bump** when a change breaks consuming projects: artifact formats or paths in `team/`, agent contract changes (reads/writes/never), or installer flag changes. Everything else is a minor bump. A model-tier change is a minor bump but triggers a review of [DESIGN.md](DESIGN.md).

## Adding a new stack

Any stack already works without a scaffold — the architect derives structure from reference repos. Add a scaffold skill when a stack becomes recurring:

1. Create `template/skills/scaffold-<name>/SKILL.md` with: setup commands, folder tree, structure rules, required config, stack-specific standards, and failure classes for the tester.
2. Add `<name>` to `SCAFFOLDED_STACKS` in `install.sh`.
3. Add 2–3 exemplar repos for the stack to `template/skills/reference-library.md`.
4. Add the stack's CI variation to `template/skills/gh-workflows/SKILL.md`.
5. New language? Add `template/skills/standards/<language>.md` — commands, the rules tooling enforces (with the config), review-only rules, and native ✗/✓ examples. Without one, the architect translates the core standards into `architecture.md ## Conventions` once per project.
6. Tag a minor release.

## Adding a new agent

1. Create `template/agents/<name>.md` following the format in the repo's engineering guidelines: frontmatter, Contract (reads/writes/never — `never:` is mandatory), Senior protocol reference, Procedure, Done when, Output format. Keep it under ~120 lines.
2. Reference skills by path — never duplicate their content.
3. Wire the dispatch point into `template/CLAUDE.md` (setup phase or delivery loop).
4. Update the agent roster table above.
5. New agent = minor bump; changing an existing agent's contract = major bump.
