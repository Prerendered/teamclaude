<!-- Loaded by planner, tester and reviewer only when a story has a property test, so the
     other dispatches don't pay for it. -->

# Property tests

A property test states a rule that must hold for every input and lets a library search
for one that breaks it. planner names them, tester writes and searches them, nobody else
does extra work for them. Most stories need none. Use one only for:

- an invariant this change touches (team/architecture.md ## Invariants);
- a round trip: encode then decode, format then parse;
- an action that can run twice: a retry, an import, a migration;
- a faster version of code that must give the same answers.

Rules:
- Test the smallest function that decides the rule, in process: real logic, an in-memory
  database at most, never a browser or the network. State the rule in its own words; one
  that repeats the code under test proves nothing.
- In the suite: a fixed seed and 100 inputs, so it gives the same result every time and
  takes well under a second. Slower → a smaller target or fewer inputs.
- tester searches once, when the property or the code under it is new or changed: 5,000
  inputs, random seed, by the `property search:` line. A counterexample is a
  failing result for dev; one that the 100 fixed inputs miss also becomes an ordinary
  test with that input.

## TypeScript

`fast-check`, imported as `import * as fc from 'fast-check'`. `tests/tools/property.ts`
holds the shared options, passed as the second argument of every `fc.assert`:

```typescript
// Keeps property tests repeatable in the suite, and random only when tester searches.
const searchRuns = process.env.PROPERTY_RUNS

export const PROPERTY_OPTIONS = searchRuns ? { numRuns: Number(searchRuns) } : { numRuns: 100, seed: 1 }
```

`property search: PROPERTY_RUNS=5000 bun test <file>` (in Git Bash on Windows).

## Rust

`proptest`. In the suite, `.cargo/config.toml` fixes them with `[env]`
`PROPTEST_RNG_SEED = "1"` and `PROPTEST_CASES = "100"`. `property search:
PROPTEST_RNG_SEED=$RANDOM PROPTEST_CASES=5000 cargo test --test <file>` (in Git Bash on
Windows).

## C#

`CsCheck` (needs .NET 10) or `FsCheck`. Fix the seed and 100 inputs in one
shared helper in the test project; verify the option names in the library's docs, and
record how to search with 5,000 random inputs on the `property search:` line.

Another language: the best-known property library for it, set up the same way.
