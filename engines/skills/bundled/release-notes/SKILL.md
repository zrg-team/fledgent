---
name: release-notes
description: "Use when asked to read the changes between two releases, account for reverts and produce a user-facing update plus a traceable review list."
license: MIT
---

# Release notes

## Method

Verify the exact base and target refs with read-only Git commands or record the boundaries of the supplied export.

Inspect merged diffs, reverts and feature flags.

Use user-visible behavior for headings.

Keep migration steps separate from known issues.

Map each draft line to a commit or PR in a private evidence table.

Never tag, push or publish as part of drafting.

## Review

Trace every claim to a landed change. Keep uncertain rollouts separate and leave releases unpublished.

## Example request

Draft release notes since the previous tag.
