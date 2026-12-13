---
name: hone-deslop
description: Remove AI-generated slop from the lines a change introduced. Use when a builder finishes a card, before review, or when the owner runs /hone-deslop.
---

# Remove AI code slop

Check the diff of this branch against `main` and remove the AI-generated slop this branch introduced. Compute the diff with `git diff $(git merge-base main HEAD)...HEAD`, plus any uncommitted changes.

Slop includes:

- Extra comments that a human wouldn't add or that are inconsistent with the rest of the file
- Extra defensive checks or try/catch blocks that are abnormal for that area of the codebase (especially if called by trusted / validated codepaths)
- Casts to `any` to get around type issues
- Any other style that is inconsistent with the file

Only touch lines this branch introduced. Do not refactor pre-existing code, and do not change behavior.

Report at the end with only a 1-3 sentence summary of what you changed.

Source: Cursor's internal `/deslop` command, shared by Eric Zakariasson (Dec 2025).
