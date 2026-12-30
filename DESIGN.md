# Why each part of the harness exists — and when to remove it

A harness component compensates for something the model cannot yet do on its own.
Each row names the weakness, the signal that it has gone, and what to do then. Review
this table at every model-tier change in `template/CLAUDE.md`.

The signals come from a project's `team/log.jsonl` and from `bench/results.md`. The
thresholds are starting estimates, not measurements: replace them as runs accumulate.

## Builders and planners

| Component | Compensates for | Signal it can go | Then |
|---|---|---|---|
| planner pins exact signatures and verifies every API | a sonnet dev cannot be trusted to research APIs mid-build | dev QUESTION rate < ~5% over a project (log.jsonl) and dev runs on opus-class | planner writes Approach + Files + Test list; Contract shrinks to the public surface only |
| finished screens indexed before Gate 1, named on each card, and read by planner, dev and reviewer (Drawn screens) | a summary standing in for the drawing: one project's design system kept a design's colors and parts and lost its layouts, and no story named a screen, so its first feature was rebuilt. Index mode asks about conflicts while they are still cheap | reviewer and verifier find no difference from a drawing over several features, and index mode returns no conflicts | let dev read the drawing alone; keep the index |
| contract PR before stories | parallel agents inventing divergent types | glossary / `types/` conflicts stop appearing in review-report.md | fold types into the first story that needs them |
| scout brief before unfamiliar code | builders dumping the repo into context | builders on models with larger effective context and `Explore`-style search | dispatch dev with map.md only |
| one worktree per ticket | parallel agents corrupting a shared tree, as fixed in `3b996ef` | model-independent | keep |
| `scripts/bootstrap-worktree.sh` | an agent inventing values for a missing env file or dependency | model-independent | keep |
| architect, designer, cicd, seer, scribe, refactor as separate roles | one context can't hold every concern at once | a single session on a current model matches their output in the benchmark | merge the roles that show no difference |
| model-tier escalation ladder | sonnet failing where opus succeeds | first-return success on sonnet ≈ opus over several projects | flatten tiers |

## Evaluators

| Component | Compensates for | Signal it can go | Then |
|---|---|---|---|
| tester writes tests in parallel, from the plan alone | a dev that writes its own tests grades itself | — | keep; this is the generator/evaluator split and is model-independent |
| one lint, typecheck and related run per card's code: tester runs, reviewer reads the record (`run-tests.mjs`) | nothing in the model: three agents repeating one slow suite made every card queue for it | the related tests take seconds, or a recorded pass keeps failing in CI | let the reviewer rerun them |
| `check-standards.mjs` runs before lint and in the merge check | a reviewer that misses a mechanical rule while it reads for design; nothing in the model decides whether a type sits in the right folder | — | keep; model-independent. A rule that keeps needing exceptions → drop that rule |
| property tests for invariants, round trips, repeatable actions, and rewrites | tests that share the blind spots of the agent that imagined the cases | searches find no counterexample over several projects | keep the fixed-seed runs; drop the search |
| flaky test rule: no reruns, sleeps or skips; fix the cause or remove the test and say why | an agent that runs a red test again until it passes, instead of fixing what broke | — | keep; model-independent. Removed tests keep piling up → the test environment is the problem |
| related code tests before the merge check, all of them only in it, also for shared code | nothing in the model: the full suite grows with the project, and every agent waited for it. In 4.0.0 shared code still ran everything before review; on one project the first three cards of a feature all touched some, so its 14 minute suite was heading for nine runs where three were needed | all code tests run in under ~2 minutes, or the merge check keeps catching `related tests missed` (log.jsonl) | first add what it caught to `flows:`; if it goes on, run every code test before review again for shared code |
| browser tests written and run once per feature, at its end; a card's merge check has only `smoke:` | nothing in the model: a browser suite takes every core, so every card queued behind it. On one project it was 12 of a merge check's 15 minutes, and in nine of nine runs it found nothing | the browser suite runs in under ~2 minutes, or the full runs keep finding faults in the app (log.jsonl, `full-run`) | more than ~3 app faults in each of two features → add a full run halfway through a feature; it goes on → put the browser tests of a card's own domain back in its merge check |
| the merge check skips files that already passed it (`run-tests.mjs --merge-check`) | nothing in the model: a new session and a repeated merge check each ran the suite on code that had just passed | — | keep; model-independent. The record is tied to the files' content and never counts after a failure |
| one review per card, on the PR (a pre-PR check mode until v4.0) | a builder can't judge its own work; two passes by the same model over the same diff overlap. The one pass runs on opus | more bugs found by the e2e gate, the feature review, or the User than before v4.0 (bench/results.md, bug-board.md) | bring back a separate pre-PR check for cards that aren't trivial |
| reviewer and security, PR and feature modes | a builder cannot judge its own work | — | keep; model-independent |
| verifier drives the real app | checks passing while the running app is broken | — | keep; model-independent |
| verifier puts each drawn screen beside the built one | nothing before it looks at the running screen: the review reads code | the User and the verifier find no differences over several features | compare one size per screen |
| UI grading criteria | evaluators drifting lenient on visual work | sub-3 scores stop appearing and the User stops finding UI bugs | keep the criteria for the designer; drop the per-screen scoring |
| evaluator calibration examples | evaluators drifting lenient without examples | a benchmark run without them finds as many bugs | delete the examples |

## Memory and recovery

| Component | Compensates for | Signal it can go | Then |
|---|---|---|---|
| `/compact` at feature boundaries | context anxiety in Sonnet-4.5-era models | current models; log.jsonl + state.md now carry the memory | keep as cost hygiene only; stop treating it as correctness |
| session-start reconcile | a session dying mid-work, which any model can do | — | keep; model-independent |
| dispatch log | no single record of what ran, on which tier | — | keep; model-independent |
| Intake, Onboarding, and Setup in the `project-setup` skill, read on demand | instructions every session and agent loads, though a project needs them once | the Overseer acts on one of those phases without reading the file (its transcript shows no read) | move the text back into CLAUDE.md |
| lessons loop | agents repeating a mistake a fresh context can't remember | lessons stop recurring, and new lines add nothing a plan already had | keep the file for the User-found bugs only |
| `guard-git.mjs` hook | a written rule that a long session can forget, for mistakes nobody can undo | — | keep; model-independent. A command it blocks wrongly → narrow the rule |
| the plan lists the old tests it changes, and dev's recorded run leaves those files out until tester has updated them | nothing in the model: dev may not edit tests and may not finish on red ones, so a story that changed old behavior left it stuck. The planner decides which, never the dev whose code is red | planner's lists are usually missing files dev then has to ask about | let the tests branch join before dev's last run |
| `check-stop.mjs` hook | a builder reporting done with red or missing tests | it never sends anyone back over a project | remove it; tester and the merge check still follow |
| archivist and repertoire | nothing carries over between projects | — | keep; model-independent |
