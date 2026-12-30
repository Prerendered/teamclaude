<!-- owner: architect · readers: planner, dev, reviewer, verifier -->

# Architecture — [Project]

## Stack
<!-- the chosen tech per use case (from tech-options.md) and the languages in use:
     Languages: typescript, rust — agents load standards/<language>.md for each -->

## Glossary
<!-- one name per domain concept, used everywhere (code, tests, stories, commits):
     <Term> — <meaning> · banned: <synonyms agents must not use>
             · judge: <banned too, but also an ordinary word in this code>
     A table works too, with a column named Banned ("none" where a term has none, and
     `judge: <words>` last in the cell). -->

## Invariants
<!-- carried from plan.md: rules that must ALWAYS hold. The Overseer checks every
     new flow against these before it becomes a story. -->

## Flows
<!-- major data/request flows as ASCII diagrams -->

## Patterns
<!-- one section per pattern: code example + rules -->

## Structure
<!-- folder tree as scaffolded on disk — must match the repo exactly -->

## Verification
<!-- per runtime component: <component> — run: <command> — drive (act): <MCP | CLI | bridge>
     — logs (observe): <file | command | MCP tool>. See .claude/skills/e2e-verification/. -->

## Local setup
<!-- what a fresh worktree needs beyond what git tracks; the Overseer applies it to
     every worktree before dispatch:
     untracked: <file> — <what it holds> (copied from the main checkout; names, never values)
     install: <command>
     shared: <dev resource: port, dev DB, dev deployment> — isolate: <per-worktree port |
             own local instance | none → cards using it never run in parallel> -->

## Tests
<!-- which tests agents run for a change; standards, Which tests to run. The Overseer
     copies this block into every dispatch that runs tests:
     related: <command that runs the tests reaching the changes since origin/main, or how to
              pick them by project or folder>
     code: <command for every code test: only the merge check runs it>
     browser: <command for every browser test: only the merge check of test-f<n> runs it> | none
     smoke: <command for the browser tests tagged @smoke: they start the app and open each
             finished feature, under about 2 minutes> | none yet
     flows: <path> → <test folders>   (one line per link that imports don't show)
     shared: <this project's shared paths beyond the standards list>
     not in CI: <tests CI can't run, and why> | none
     property search: <command for one test file with 5,000 inputs and a random seed>
             | none yet -->

## Conventions
<!-- only for a language with no standards/<language>.md: the core standards
     translated once into it — casing, files, error model, tests tree, lint/format
     commands — plus native ✗/✓ examples. Agents never re-translate. -->

## Decisions
<!-- one line per decision: chose <X> over <Y, Z> because <reason>  [ref: <link>] -->
