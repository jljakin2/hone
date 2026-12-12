---
name: card
description: Turn what the owner has just described into Linear cards with acceptance criteria, as Draft. Use only when the owner types /card.
disable-model-invocation: true
argument-hint: "[what to build, or nothing to use the conversation so far]"
---

# Write cards

Turn the conversation, or `$ARGUMENTS`, into cards. Do not interview the owner; work from what has been said and from `docs/product.md`. Ask one question only if a card cannot be written without the answer.

## Slice

- Each card is a thin, complete path through every layer it needs (data, server, screen, tests). Not one layer of a larger thing.
- A finished card can be used or checked by itself.
- Each card is small enough for one agent in one fresh session.
- Work that makes a later card easier comes first, as its own card.
- One mechanical change that touches the whole codebase is not sliced thin. Sequence it: add the new form beside the old, move callers over in batches, then delete the old form. Each step is a card blocked by the one before.

## Write

Every card uses this template exactly. No file paths or code in a card; they go stale.

```
Why: one sentence on what the writer gets from this.
Done when:
  - [ ] a line someone can check by using the app
  - [ ] another
Not in this card: what a reader might assume is included and is not.
Proof: the test that shows each line, plus a screenshot when a screen changes.
Blocked by: card IDs, or nothing.
```

A "Done when" line describes what a user can do or see, never how it is built.

Before showing them, check every card against the product rule in AGENTS.md. A card that would have the assistant write, outline or rewrite for the user is not written. Say so instead.

## Show, then publish

List the cards for the owner: title, blocked by, what it delivers. Ask whether the size is right and whether any should merge or split. Revise until approved.

Then create them in Linear in the **Draft** status, blockers first, using Linear's blocking relation. Never create a card in Open. The owner moves cards to Open.

Adapted from `to-spec` and `to-tickets` in mattpocock/skills (MIT), commit 26fa27a.
