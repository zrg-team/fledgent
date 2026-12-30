---
name: multicam
description: "Use when asked to align two or more recordings with separate microphone tracks and generate a cut timeline the editor can reopen."
license: MIT
---

# Multi-camera edits

## Method

Use ffprobe to read start times, frame rates and sample rates.

Choose one clock and mark a shared transient.

Verify later transients to distinguish a constant offset from drift.

Keep cuts on frame boundaries and continuous audio on the master clock.

Preserve the source paths and timebase in the edit list.

Flag uncertain sync instead of guessing.

## Review

Check offset at the beginning, middle and end. Report drift before applying edits.

## Example request

Sync two camera angles with a clap.
