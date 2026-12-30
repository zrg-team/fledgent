---
name: level-maps
description: "Use when asked to take a tile sheet and build an editable map with collisions, exits, spawn points and a playable route."
license: MIT
---

# Playable level maps

## Method

Read tile dimensions, spacing, margin, firstgid and flip flags from the tileset.

Keep visual layers separate from blocked cells and named spawn, trigger and exit objects.

Use a route search that respects movement rules and player width.

Save relative resource paths and a preview with collision and path overlays.

## Review

Load the map in a clean project. Find unreachable exits, blocked starts and broken tile references.

## Example request

Make a forest maze from this 16-pixel tileset.
