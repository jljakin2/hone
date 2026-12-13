---
name: hone-review
description: Hone's pre-handoff pass on one card's changes. Runs deslop, then code review, then an interface review when the change touches UI, then checks the diff against the card. Run by the builder before it reports done, or by the owner with /hone-review.
argument-hint: "[working|branch] (default: branch + uncommitted)"
---

# Pre-handoff review

Passes run in this order. Mutating passes come before read-only ones.

## Scope

The scope is this branch against `git merge-base main HEAD`, plus uncommitted changes and untracked files. Exclude lockfiles, generated output, `proof/` and everything under `.claude/skills/` that `VENDORED.md` lists. Name what you excluded.

The scope touches UI when any file in it is a component, stylesheet, design token, icon, motion or user-facing string file.

## Pass 1: Deslop (mutates)

Follow `.claude/skills/hone-deslop/SKILL.md` on the scope.

## Pass 2: Code review (read-only)

Invoke the built-in `code-review` skill on the scope at `medium`. Do not pass `--fix` or `--comment`. Carry its findings into the report unchanged.

## Pass 3: Interface review (read-only, UI only)

Skip when the scope does not touch UI and say so. Otherwise load the `interfaces:better-interface` skill and follow it on the scope. If the plugin is not present in this session, report `Not run: interfaces plugin not present` and continue.

## Pass 4: Data review (read-only, database only)

Skip when the scope has no migration, policy or query change. Otherwise check the change against the security checklist in `.claude/skills/supabase/SKILL.md`: row-level security on every new table, a policy for each operation the feature uses, and a test that a second user is refused.

## Pass 5: Card check

Quote the card's "Done when" and "Not in this card" lines. Say in one paragraph whether the diff delivers the first and stays out of the second, and whether it broke the product rule in AGENTS.md. Do not edit anything in this pass.

## Report

1. **Scope**: files in scope, exclusions, whether it touches UI or the database.
2. **Deslop**: its summary, or `nothing to remove`.
3. **Code review**: findings, most severe first, or `no findings`.
4. **Interface review**: findings and verdict, or the skip line.
5. **Data review**: findings, or the skip line.
6. **Card**: the Pass 5 paragraph.
7. **Verdict**: `Ready for the evaluator` or `Not ready`, with the blocking items listed once.

Never commit outside your own worktree. Never push.
