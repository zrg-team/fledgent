---
name: adaptive-music
description: "Use when asked to turn loops and stems into an interactive score that switches between exploration, danger and recovery on cue."
license: MIT
---

# Adaptive game music

## Method

Map state names to aligned stems sharing a sample rate, bar length and loop boundary.

Derive switch times from the Web Audio clock.

Schedule the next beat or bar, crossfade gains and cancel superseded requests.

Provide a local control for each state and log scheduled versus actual transition times.

## Review

Trigger every transition near and between beats. Check repeated triggers, silence and clipping.

## Example request

Switch from exploration to combat on the next bar.
