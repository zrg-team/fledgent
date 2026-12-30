---
name: branching-dialogue
description: "Use when asked to turn a script into playable choices with flags, consequences and alternative endings. Preserve line IDs for translation."
license: MIT
---

# Branching dialogue

## Method

Separate dialogue text from transitions.

Give each node a persistent ID, guard and state changes.

Use a small JSON graph with an offline reader or compile Ink when the project uses it.

Keep restart deterministic.

Explore reachable node and flag combinations with a cap, distinguish deliberate loops and show a path to every ending.

## Review

Traverse each branch with sample states and report unreachable endings or unintended loops.

## Example request

Make a mystery at a night market with three endings.
