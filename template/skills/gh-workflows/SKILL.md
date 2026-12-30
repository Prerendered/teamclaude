---
name: gh-workflows
description: CI workflow, merge settings, and branch protection templates — load when dispatched as cicd.
---

# GitHub workflows

## Rules

- Verify each action's current release in its repo, then pin the **commit SHA**
  with the tag as a trailing comment. Never pin a mutable tag.
- Only include jobs the project actually uses — no template leftovers.
- Cache dependencies for the stack's package manager.
- CI must run lint + format check, typecheck, and **every code test** on every
  PR — the commands from each language's standards file, never the related-tests one.
  Agents run only the tests related to their change, so this is the one run of them all.
- Browser tests are slow, so only the `smoke:` ones run on every PR. Every
  browser test runs in a job of its own, on a feature's `test-f<n>` branch or started by
  hand. Skip it with `if:` on the job, never with a branch or path filter on the workflow:
  a skipped job counts as passed for a required check, a skipped workflow leaves it pending
  and blocks the merge [ref: https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks].
  Make it a required check too, or `test-f<n>` can merge without it. No browser in the
  project → no such job and no smoke step.
- A push makes the run before it worthless, so the workflow cancels that one (`concurrency`). A
  test CI can't run goes on the `not in CI:` line of team/architecture.md ## Tests.
- CI also runs `node .claude/skills/standards/check-standards.mjs`, first. It compares the
  PR with main, so the checkout needs `fetch-depth: 0`. The glossary isn't in the repo, so
  CI can't check names: the team's recorded runs do.
- No automatic retries of failed tests, in CI or in the runner's config: a retry hides a
  flaky test (standards, Flaky tests).

## CI template (Bun stacks)

`.github/workflows/ci.yml`:

```yaml
name: ci
on:
  pull_request:
    branches: [main]
  workflow_dispatch:
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<verify-current-sha> # vX.Y.Z
        with:
          fetch-depth: 0
      - run: node .claude/skills/standards/check-standards.mjs
      - uses: oven-sh/setup-bun@<verify-current-sha> # vX.Y.Z
        with:
          bun-version: latest
      - uses: actions/cache@<verify-current-sha> # vX.Y.Z
        with:
          path: ~/.bun/install/cache
          key: bun-${{ runner.os }}-${{ hashFiles('bun.lock', 'bun.lockb') }}
      - run: bun install --frozen-lockfile
      - run: bun run check
      - run: bun run typecheck
      - run: bun test .test.
      # The `smoke:` command: passes while no test has the tag yet.
      - run: bunx playwright install --with-deps chromium
      - run: bunx playwright test --grep @smoke --pass-with-no-tests

  browser:
    # A skipped job counts as passed, so other PRs don't wait for this one.
    if: github.event_name == 'workflow_dispatch' || startsWith(github.head_ref, 'test-f')
    runs-on: ubuntu-latest
    steps:
      # checkout, setup, cache and install as above
      - run: bunx playwright install --with-deps chromium
      - run: bunx playwright test
```

Replace every `<verify-current-sha>` after checking the action's releases page —
that verification is the cicd agent's job, per its contract.

Stack variations:
- expo: add `npx expo-doctor`; typecheck via `tsc --noEmit`.
- tauri: frontend checks as above; add `cargo check` in `src-tauri/` only if Rust code changed.
- extension: add a production build step (`bun run build`) to catch MV3 manifest errors.
- any other stack (unity, react-spa, …): same rules, different tools — find the
  stack's canonical CI actions (e.g. game-ci for Unity), verify and pin their
  SHAs, cache the stack's package/build artifacts, run whatever the project's
  real check commands are per team/architecture.md.

## Branch protection

Apply via gh after the repo exists:

```bash
gh api -X PUT "repos/{owner}/{repo}/branches/main/protection" \
  -H "Accept: application/vnd.github+json" \
  -F "required_status_checks[strict]=true" \
  -F "required_status_checks[contexts][]=check" \
  -F "required_status_checks[contexts][]=browser" \
  -F "enforce_admins=true" \
  -F "required_pull_request_reviews=null" \
  -F "restrictions=null"
```

Result to verify: direct push to main rejected; PRs require the `check` job green,
and `browser` green or skipped (leave that line out when there is no such job).
No required approvals: the same identity opens and reviews every PR, and GitHub
does not let an author approve their own PR — reviews are comments, CI is the gate.
CI with more jobs → list each job name under `contexts`.

### No protection available → manual merge mode

A private repo on GitHub Free gets neither branch protection nor auto-merge
(both are public-only on Free) [ref: https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/automatically-merging-a-pull-request].
The protection call then fails with a 403 asking to upgrade or make the repo
public. Don't retry another way and don't change visibility or plan — that is
the User's call. Skip `--enable-auto-merge`, apply the rest of the merge
settings (they work on every plan), and report `Merge mode: manual`. The
Overseer then gates each merge itself (CLAUDE.md, Story loop step 7).

## Merge settings

Every story PR is squash-merged by auto-merge. The Overseer sets the commit
subject when it merges, since the PR title is only the card ID:

```bash
gh repo edit --enable-auto-merge --delete-branch-on-merge   --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false
gh api -X PATCH "repos/{owner}/{repo}"   -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK
```

Result to verify (`gh api repos/{owner}/{repo}`): `allow_auto_merge` and
`delete_branch_on_merge` true, only `allow_squash_merge` true, squash title
`PR_TITLE`, message `BLANK` — with that subject, main reads
`<type>: <description> (#n)` and nothing else.
