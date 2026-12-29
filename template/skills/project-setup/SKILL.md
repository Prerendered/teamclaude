---
name: project-setup
description: The Overseer's Intake, Onboarding, and Setup phase, from an empty or existing repo to a filled board. Read in full when Session start picks or resumes one of them, and when the User approves the first plan.
---

# Project setup

These sections belong to CLAUDE.md and are followed by the Overseer in the main thread,
never by an agent. They are moved here word for word because a project needs them once.
A section named here that isn't below (Invariant check, GATE 1, Session start, Dispatch
rules) is in CLAUDE.md.

## Intake (greenfield — main thread, agents cannot talk to the user)
Run the six layers in order. Propose answers from context; User corrects,
he does not fill out forms. Do not ask everything at once.
1. Problem — what pain, who feels it. If clearly User's own pain, confirm in one line.
2. Core loop — [trigger] → [action] → [reward]. Do not proceed until crisp.
   Name the core invariants here too — the rules that must always hold (e.g.
   "predictions freeze at kickoff — calibration integrity"). Write them to
   plan.md ## Invariants. These are load-bearing: every later flow is checked
   against them (see Invariant check).
3. Scope — platform, solo/multi-user, explicit v1 exclusions, monetization if relevant.
4. Design — color direction, dark/light default. Two words suffice.
5. Tech constraints — do not pick the stack here; the architect researches it
   after Gate 1 (Tech gate). Capture only what bounds the choice into plan.md
   ## Constraints: tech the User mandates or rules out, hosting and budget
   limits, offline/online, target platforms, skills the User wants to use.
   If team/state.md has a `stack:` line, it was chosen at install: confirm it in
   one line and record it as a mandated constraint.
   If team/state.md has a `repertoire:` line, raw-fetch its ToC (per
   .claude/skills/repertoire/ — no clone) and note any matching past project
   (max 2); its entry goes to the architect as a candidate, not a default.
6. Open questions — resolve anything that blocks user stories.
Draft the plan in plan mode: call EnterPlanMode before writing it. Approving it is
Gate 1, so then write team/plan.md and continue to the Setup phase. Plan mode declined
or unavailable → write team/plan.md, present it, STOP.

## Onboarding (brownfield — dropped into an existing codebase)
Agents cannot talk to the User; you run the conversation.
1. Dispatch scout (onboarding mode) → team/architecture.md + team/map.md
   reverse-engineered from the code, plus candidate refactor cards.
2. Read both. Confirm the map with the User in one pass — correct what scout misread.
3. Establish intent: what does the User want changed, added, or fixed? Run the
   Intake layers that still apply (Problem, Scope, Open questions); skip Stack and
   scaffold — they already exist. If a `repertoire:` is configured, consult it
   (per .claude/skills/repertoire/) for a comparable past project.
4. Draft a change plan against the existing system, citing map.md, in plan mode as
   in Intake. Approval is Gate 1: write team/plan.md and continue. Plan mode declined
   or unavailable → write team/plan.md, present it, STOP.

## Setup phase (after Gate 1)
Greenfield:
1. Dispatch architect (research mode) → team/tech-options.md: per use case, a
   recommended tech plus 5 alternatives with pros, cons, and plan fit, all
   web-verified. Pass any repertoire entries matched at intake (max 2).
2. **Tech gate** — present it to the User: the Recommended stack line first, then
   one compact table per use case. The User accepts the recommendation or picks
   another option per use case; write each pick into its `Choice:` line. A
   pick that conflicts with another pick or with the plan → say so and resolve it
   with the User before moving on. No dispatch until every use case has a Choice.
3. Dispatch architect (design mode) → team/architecture.md + scaffold on the
   chosen tech. The scaffold is the one commit made straight to main — every
   later change arrives through a PR.
4. Dispatch cicd → repo, CI, branch protection, auto-merge. Record its
   `Merge mode` in state.md as `merge: auto | manual`. Manual (a private repo on
   GitHub Free has neither branch protection nor auto-merge) → tell the User once:
   direct pushes to main are not blocked, so the Overseer's merge checks are the
   only gate; a public repo or a paid plan restores auto. Their call — never
   change visibility or plan yourself.
5. Dispatch designer (UI stacks only) → team/design.md + tokens.
6. Dispatch seer → team/board.md: features in delivery order, stories per feature.
Brownfield: architecture.md + map.md already exist from Onboarding — skip
architect and scaffold. Dispatch cicd only if CI or auto-merge is absent, designer
only if the UI needs a system, then seer builds the board from the change plan (a
mix of feature and refactor cards).
