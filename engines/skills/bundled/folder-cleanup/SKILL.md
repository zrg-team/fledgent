---
name: folder-cleanup
description: "Use when asked to plan a reversible reorganization across arbitrary files with destinations, conflicts, duplicates and an undo manifest."
license: MIT
---

# Folder cleanup

## Method

Restrict enumeration to the chosen directory and skip symlinks and special files.

Inventory relative path, size and modified time.

Compare equal-sized files byte for byte before declaring duplicates.

Check reserved names, case folding, cycles and existing destinations.

Default to a dry run.

Apply only approved moves, recheck identity before each step, log the inverse and never delete duplicates automatically.

## Review

Handle case-insensitive clashes and same-size different files. Keep the preview free of changes.

## Example request

Plan a cleanup of my downloads without moving files.
