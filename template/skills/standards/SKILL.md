---
name: standards
description: Coding standards — load before writing or reviewing any code. This file holds the rules for every stack; then load only the language files for the project's languages.
---

# Coding standards

## Precedence and languages

This skill outranks repo precedent. When existing code contradicts a rule here,
follow the rule or ask the Overseer — never silently copy the existing pattern
because "that's how the repo does it". Inheriting debt is a deviation, and a
deviation needs a recorded reason (senior-protocol rule 4).

Then read the language file for each language in team/architecture.md ## Stack —
only those: `typescript.md`, `csharp.md`, `rust.md` beside this file. A language
with no file here: its conventions are in team/architecture.md ## Conventions —
the architect translates these core rules into it once, at design time, from the
ecosystem's official style guide, with native ✗/✓ examples in the language files'
format. Agents use that one translation; never re-translate per task.

Tooling first: every rule a linter, formatter, or compiler can check is enforced
by config and CI (each language file lists them). `check-standards.mjs`, beside this
file, checks the rules below that linters don't know, on the lines and files a branch
adds. It runs by itself at the start of every recorded run (Which tests to run) and in
the merge check, so nobody checks these by eye:

| Rule | What it catches |
|---|---|
| `names` | a banned glossary synonym in a declared name or a new file's name (local only: the glossary isn't in the repo) |
| `types`, `constants` | one declared outside its home folder: TypeScript types and constants, C# enums, records and public constants, Rust constants |
| `readme` | a new top-level folder in `src/` or `tests/`, or a new `src/features/<domain>/`, with no README.md |
| `header` | a new file in `src/` that doesn't open with its purpose line |
| `length` | a component file that passes 150 lines |
| `comments` | a comment naming a card, story, bug, criterion or team/ file |
| `tests`, `todo` | a test beside its source; a TODO with no owner |

It says something right is wrong → never bend the code to please it. Return a
`technical` QUESTION: the Overseer moves the word to `judge:` in the glossary, or adds a
line to `.claude/standards-exceptions.json` with the path, the rules, and why.

The prose rules that are left are the ones no tool can check — those are what review is
for.

## Naming

- Names come from team/architecture.md ## Glossary. One name per domain concept,
  everywhere — code, tests, branches, commits. A banned synonym is a defect; one
  listed under `judge:` is also an ordinary word in this code, so the reviewer decides. The
  glossary is one line per term, as below, or a table with a Banned column. A
  new domain concept is proposed in the plan, never invented in code.
- Casing follows the language file.
- Functions: verb + noun, no abbreviations. The verb says what happens:

| Verb | Use for |
|---|---|
| `get` | Read single item |
| `list` | Read collection |
| `create` | Insert record |
| `update` | Modify record |
| `delete` | Remove record |
| `format` | Transform for display |
| `parse` | Transform raw input |
| `validate` | Check validity |
| `calculate` | Compute derived value |
| `build` | Construct complex object |
| `handle` | Event handler only |
| `on` | Callback prop / event only |

- Booleans: `is` / `has` / `can` / `should` / `did` prefix, in the language's casing.
- A name that needs a comment to explain it is the wrong name — rename it.

```
Glossary: Workout — a planned set of exercises · banned: session, routine, training

✗ fetchSession(id)      ✗ getWkt(id)         ✗ data, info, temp, handleStuff
✓ getWorkout(id)        ✓ listWorkouts()     ✓ isWorkoutComplete
```

What review blocks, in every language (casing per the language file):

| Written | Why it fails | Fix |
|---|---|---|
| `getSession(id)` | `session` is a banned synonym of Workout | `getWorkout(workoutId)` |
| `calcVol(s)` | abbreviations | `calculateVolume(sets)` |
| `totalLoad` | `load`, `total` banned for Volume | `volume` |
| `data`, `info`, `result2`, `temp` | names that say nothing | the concept: `workout`, `volumeSummary` |
| `warmup` (boolean) | no boolean prefix | `isWarmUp` / `IsWarmUp` / `is_warm_up` |
| `processWorkout()` | vague verb | the table's verb: `validateWorkout()` |
| `m_store`, `strName` | Hungarian notation | `_workoutStore` (C#), `name` |

## Comments

Comments explain **why**, never **what**. If you need to explain what the code
does, rename or split it.

Write for a developer who has only the repo: no board, no plans, none of your
research. A comment that needs any of those to make sense gets rewritten.

Comment for: business rule rationale, non-obvious workarounds, external links,
TODO/FIXME with owner. Nothing else — most functions carry no comment at all.

Length: **one line**, placed directly above the line it explains. A reason that
truly needs more:
- the language has doc comments (TSDoc `/** */`, C# `///`, Rust `///`, Python
  docstrings) → put it in the doc comment of the function or type it belongs to,
  not as an inline block. Summary line first, then the why — what a caller must
  know that the signature doesn't say. Never restate parameter names or types.
- no doc comments → 2–3 inline lines at most.
Either way, past a few lines is a design smell: split the code or move the
rationale to the Decisions block.

Never:
- restate the code, or narrate it step by step;
- changelog comments — `added for login`, `now uses the cache`, `fixed bug where…`.
  History lives in git, not in the file;
- anything only the local team/ files explain: card, story, bug, feature, decision,
  or invariant IDs (`US-12`, `card 68`, `(I2)`, `D5`, `F4`), criterion numbers,
  document sections (`§07`), `per the plan`, team/ paths. None of it reaches the
  repo, so the comment points nowhere. State the rule or reason itself;
- memory addresses and offsets from research — `TryAdd (0x333D580)`. They change
  with each build and say nothing to the reader. Name the method; an address the
  code actually uses is a named constant;
- comments addressed to the reviewer or the User — `as requested`, `note: …`;
- commented-out code — delete it; git has it;
- section dividers or banners inside a file.

TODO format: `TODO(user): <what and why deferred>` — owner always required.

What gets a comment (each language file's Reference example shows it in code):

| Where | Comment | Why |
|---|---|---|
| Top of the file | header line | why the file exists |
| A function whose business rule needs 2+ lines | doc comment on the function | the rule lives on the declaration, not in the body |
| A constant or literal hiding a reason (`40`, a timeout) | one line, at its definition | the number alone doesn't say why |
| A line that looks pointless or wrong (a cast, a workaround) | one line above it | it would get "fixed" by the next reader |
| A function, field, or type whose name says it all | none | the name is the documentation |
| A signature that tells the caller everything | none | the doc comment would only restate it |

Expect a few comment lines per screen of code, each saying what the code can't.

```
✗ narrating, changelog, ticket ref, dead code — and a block where none is needed:
    // added for US-12 per the plan
    // loop over the sets and add up the reps
    // fixed: was returning null before
    // const legacyTotal = sumLegacy(sets)
    function calculateVolume(sets) {
      return sets.filter(isWorkingSet).reduce(addRepsTimesWeight, 0)
    }

✓ one line, only where the reason isn't in the code:
    function calculateVolume(sets) {
      // Warm-up sets don't count toward volume — coach's rule.
      return sets.filter(isWorkingSet).reduce(addRepsTimesWeight, 0)
    }

✗ local IDs and research notes the reader can't look up:
    // Reads only (I2), mirroring Storage.TryAdd (0x333D580): an empty slot wins, else…

✓ the same reason in plain words:
    // Picks a slot the way the game's Storage.TryAdd does, so the count we show is
    // what a store will accept.

✓ a longer reason goes in the doc comment, not the body (syntax: language file):
    /**
     * Pushes workouts to Strava in batches.
     * Strava bans the token for an hour past 100 req/15 min, so batches stay at 90
     * and the first 429 stops the run instead of retrying.
     */
    function syncWorkoutsToStrava(workouts) { … }
```

## File header

One line at the top of each source file (after any directive the framework
requires first, such as `'use client'`), in the language's line-comment syntax:

```
// <why this file exists — one sentence>
// caution: <optional — a real non-obvious constraint only>
```

No exports list, no dependency list — the code already says both.

```
✗ // purpose: workout utils · owns: calculateVolume, formatDuration · deps: @/lib/units
✓ // Derives training volume from logged sets — the number every progress chart reads.
✓ // caution: runs inside the sync worker; no DOM access.
```

## Project layout

Binding on every project, any language, scaffolded or not. Scaffold skills only
add the stack's specifics (route folders, a backend folder) on top:

```
README.md                 ← what it is, setup, run — and a "Project structure" section
.mcp.json                 ← project MCP servers (e2e-verification)
src/
├── <entry>/              ← the framework's entry points / routes — thin, compose features
├── features/<domain>/    ← code per glossary domain; one-way imports: entry → features → shared
├── lib/                  ← shared code used by 3+ features
├── types/<domain>        ← every type (Types and constants)
└── constants/<domain>    ← every constant
tests/                    ← mirrors src/ (Tests), plus flows/ and tools/
scripts/                  ← repo tooling the team runs, never application code
```

Folder names follow the language's casing (`Types/`, `Constants/` in C#).

### Structure READMEs

A new dev or a fresh Claude session reads these first — team/ is local, so the
repo itself must explain its shape.

- Root `README.md` has a `## Project structure` section: the tree two levels
  deep, one line per folder, and the rules (import direction, where types,
  constants, and tests go).
- Every top-level folder in `src/` and `tests/`, and every `features/<domain>/`,
  has a `README.md` of 3–8 lines: what belongs here, what doesn't, how files are
  named. No file lists — they go stale.
- Whoever adds or reshapes a folder updates its README in the same PR. The
  architect writes the first set at scaffold; scribe checks them against the real
  tree at every Feature acceptance.

```markdown
# features/workouts

Everything about planning and logging a Workout (glossary: Workout, WorkoutSet, Volume).

- components/ — UI for this domain only; hooks/ — its data hooks; lib/ — its business rules.
- Not here: Workout types (src/types/workout.ts) and limits (src/constants/workout.ts).
- Other domains never import from this folder's internals — only shared code moves to lib/.
```

## Types and constants

One home each, split by glossary domain — never declared inline in feature code,
never defined twice:

```
src/types/workout.ts        ← Workout, WorkoutSet, VolumeSummary
src/constants/workout.ts    ← MAX_SETS_PER_WORKOUT
src/types/user.ts
src/constants/user.ts
```

- File name = the glossary domain. A type or constant used across domains goes in
  the domain that owns the concept, never copied into the other.
- The one exception: a component's own props type, or a hook's own result type, stays at
  the top of its file — it changes with the component or hook and nothing else uses it.
- A generic utility type that ships with its functions (e.g. `Result` with
  `ok`/`err`) lives with them in `lib/`.
- No magic numbers or strings in code — a constant with a why-comment at its
  definition. Design tokens (colors, spacing, radii) are not constants; they
  live in the theme config.
- Before adding one, search `types/` and `constants/` — the concept may exist.
- Languages adapt the folder names and casing (language file); the rule holds.
- New types and constants for a feature land first, in its contract PR
  (branch `contract-f<n>`, the Overseer's Feature start), so parallel stories
  never edit the same file.

## Design principles

- **KISS**: Simplest solution that works. Exception: measurable perf/UX improvement earns complexity — but only when you can point to the specific problem it solves right now.
- **YAGNI**: Build for the current story. Generalise at the second real use case, not before.
- **Single Responsibility**: One file, one function, one component — one job. Split if you need "and".
- **Composition over Inheritance**: Compose small units. Inherit only where the framework requires it.
- **Fail Fast**: Validate at the boundary — every external input is checked where it enters. Never `null` to signal failure.
- **Colocation**: Keep code close to where it's used — new code starts in its feature folder. Promote to shared at 3+ feature uses. Duplication is cheaper than the wrong abstraction.

## Tests

Separate test tree on **every** stack — this rule survives repo precedent. Never
inline with source: no Rust `#[cfg(test)] mod tests` in the source file, no
`Component.test.tsx` beside the component.

Layout — binding on every project, scaffolded or not, greenfield or brownfield.
`tests/` at the repo root mirrors `src/` path for path; the file name follows the
language's test convention (language file):

```
src/app/components/workout-tab/workout-tab.tsx
tests/app/components/workout-tab/workout-tab.test.tsx
```

- `tests/flows/<glossary domain>/` — flow and browser tests (e2e-verification layer 1); a flow
  spans many files, so it has no single mirror.
- `tests/tools/` — test tooling only: MCP servers (`tests/tools/mcp/<name>/`),
  the game test bridge, fakes. Never imported by app code.
- `flows` and `tools` are reserved: `src/` never has top-level folders by
  those names.
- A code root outside `src/` (e.g. `convex/`) mirrors under `tests/<root>/`.
  Where the toolchain fixes the location (a Rust crate's `tests/`, a C# test
  project, Unity's `Assets/`), the language file says where — the closest mirror
  the toolchain allows, never inline by choice.
- No log files in the repo: runtime output is read from the running process
  (e2e-verification); a test that must dump output writes to the OS temp dir.

Ownership: the tester agent authors all tests (unit + criteria + flow + browser). Dev never
writes tests — dev's obligation is to break none of the existing ones.

### Which tests to run

A browser test drives the built app in a browser. Every other test is a code test.

| When | What runs | Who |
|---|---|---|
| While a card is built | the code tests its change can reach (below) | tester; dev only a part (dev.md) |
| A card's merge check | every code test, and the few browser tests of `smoke:` | the merge check |
| A feature's end, before the User tests it | every code test and every browser test | the merge check of `test-f<n>` |

No agent runs a whole suite, or a browser test outside its own files: not for shared code,
not when unsure. Browser tests are written at the feature's end too (e2e-verification,
layer 1), so a card adds none. Two exceptions, where the card runs that one file: a bug
that only a browser can show, and an old `smoke:` test that the card changes.

Before the merge check, run every code test the change can reach: old tests included, not
only the ones this branch edits. List the
changed files (`git diff --name-only origin/main...HEAD`) and account for each one,
using the `Tests:` block of your dispatch:

| Changed file | Run |
|---|---|
| Source code | the `related:` command, and the file's mirror in `tests/` |
| Anything under `features/<domain>/` | also the code tests in `tests/flows/<domain>/` |
| A path on a `flows:` line | also the code tests in the folders that line names |
| A test | that test |
| Shared: `lib/`, `types/`, `constants/`, common components, database schema or migrations, public contracts, test helpers (not a new one that only this card's tests use), config, lockfiles, any `shared:` path | the `related:` command, which follows imports into every feature, and the code tests in the flow folder of each domain this card works in |
| Deleted or moved, or read at run time instead of imported (data, assets, translations) with no `flows:` line | the tests that name it or its folder (search `tests/`) |
| Prose docs | nothing |

- Unsure what a change reaches → the shared row, and say what you're unsure of on your
  `Tested:` or `Tests:` line. No `Tests:` block → ask the Overseer for it.
- A run that executed 0 tests is not a pass, whatever its exit code: most runners exit
  0 when nothing matches. Changed source and 0 tests → the tests of the file's folder.
- Code tests listed under `not in CI:` run on every card, because no later check runs them.
  Browser tests listed there run on this machine at the feature's end.
- Run them through the recorder, from `Workdir`, so nobody has to repeat the run:
  `node .claude/skills/standards/run-tests.mjs --by <your agent name> --first "<lint + format check>" --first "<typecheck>" "<test command>" …`
  The standards check goes first by itself. It and the `--first` checks take seconds, and
  one that fails stops the run before the tests.
  It exits with the tests' real exit code and ties the result to the exact code. No
  Node on this machine → run the commands directly, check the script's rules (top of this
  file) by eye, and report the result yourself.

The block is team/architecture.md ## Tests:

```
related: <command that runs the tests reaching the changes since origin/main (language file)>
code: <command for every code test: only the merge check runs it>
browser: <command for every browser test: only the merge check of test-f<n> runs it> | none
smoke: <command for the browser tests tagged @smoke: they start the app and open each finished feature, under about 2 minutes> | none yet
flows: <path> → <test folders>
shared: <this project's other shared paths>
not in CI: <tests CI can't run, and why> | none
property search: <command for one test file with 5,000 inputs and a random seed> | none yet
```

`flows:` holds one line per link that imports don't show: an API route or event a
screen depends on, a translation file, a feature that another feature's flow passes
through. `smoke:` is what still shows on each card that the app starts and its main screens
open; without a browser it is `none yet`. The Overseer keeps both.

### Flaky tests

A test that fails and then passes on the same code is flaky, and flaky is a bug.

- Never run a failing test again to get a pass. The recorder reports a pass that follows
  a failure on the same code as FLAKY, and the reviewer fails it until the cause is
  written down. A broken environment (a missing install, a busy port) is a cause: fix it,
  say so in your report, run again.
- Never skip it, loosen it, raise its timeout to hide it, add a fixed sleep, or turn on
  the runner's retries. Wait for the condition itself: the element, the response, the event.
- Usual causes: work nobody awaited, state shared between tests, their order, the real
  clock, unseeded random data, a fixed port, a real network call.
- The card's change can reach the test → the card fixes it. Otherwise it gets its own bug
  card, severity high, and tester works it (tester.md, Flaky card).

## Git

Branches: the ticket — `us-<n>-<slug>` (story), `b<n>-<slug>` (bug), `contract-f<n>` (a feature's types and constants), `docs-f<n>` (feature docs), `test-f<n>` (a feature's browser tests and coverage gaps); kebab-case. One ticket per branch. Branch off `origin/main` only. Deleted on merge. Never commit directly to `main`.

Commits: `<type>: <description>` — imperative, lowercase, no period (`feat: add user auth and cache`). Types: feat, fix, test, refactor, docs, chore, ci. No ticket ID in the message — the branch and PR title carry it. Squash merge to `main` via auto-merge, with the subject `<type>: <description> (#<pr>)`; PRs require green CI.

Commit body: terse. The subject line alone is enough for most commits; add a body only to record *why* a non-obvious change was made, in one or two lines — never a multi-paragraph changelog restating the diff.

PR title: only the card ID — `US-123`, `B12`, `contract-f2`, `docs-f2`, `test-f2`. Everything else goes in the PR body, lean:

```
<story title>                   (bug: <bug>)

<2–3 line summary>

- [x] <criterion>                (bug: - [x] regression test passes)
```

Nothing else in the body, and never a link into team/ (local only).

Author: the User's own git and gh identity. No `Co-Authored-By` trailers and no "Generated with" lines in commits, PR titles, PR bodies, or review comments.

## Post-change checklist

Run after every code addition or edit. Fix violations inline — never report and
leave for the user.

1. **Tooling** — the language file's lint + format check and
   `node .claude/skills/standards/check-standards.mjs`, exit 0. These cover
   every mechanical rule; don't re-check those by eye.
2. **Self-review** — what no tool checks:

```
Names: glossary terms only, `judge:` words used right; verb+noun functions; boolean prefixes
Comments: why-not-what; inline = one line; longer → doc comment (3 inline max without one); none where the code says it; readable with only the repo: no decision or plan it can't show, no memory addresses; no changelog, reviewer notes, commented-out code
Header: the line says why the file exists
Layout: a reshaped folder's README updated in this PR; a new one says what belongs there
Types/constants: in the right domain's file; none duplicated; no magic numbers
Design: one job per file/function; no speculative abstraction; boundary input validated
Errors: the language file's error model; nothing swallowed silently
Tests: the tests your role runs pass; none deleted or weakened (authoring: tester)
Security: no secrets, no sensitive data in URLs or logs
Language file: its review-only rules
```

## Before opening the PR

```
[ ] typecheck/build — zero errors (language file's command)
[ ] related tests (Which tests to run) — zero failures, recorded on this exact code
[ ] lint + format check — zero errors
[ ] Post-change checklist passed
[ ] Acceptance criteria fully met
[ ] Branch clean — no unrelated changes
[ ] Branch pushed
```
