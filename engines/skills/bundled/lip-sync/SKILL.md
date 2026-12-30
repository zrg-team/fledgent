---
name: lip-sync
description: "Use when asked to turn voice takes into timed mouth poses and a preview using the creator’s character artwork."
license: MIT
---

# Dialogue lip sync

## Method

Use a supplied phoneme track or Rhubarb if available.

With only audio, label an amplitude-based open and closed preview as approximate.

Keep cue timestamps in seconds and round absolute boundaries to the target frame rate once.

Fill silence with rest poses.

Map unavailable shapes explicitly and keep overrides editable.

## Review

Check mouth closure in silences and manually review fast phrases and language-specific sounds.

## Example request

Map my dialogue to these six mouth sprites.
