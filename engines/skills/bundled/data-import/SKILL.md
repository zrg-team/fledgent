---
name: data-import
description: "Use when asked to turn messy exports into a repeatable database import with explicit column mappings, rejected rows and a rollback plan."
license: MIT
---

# Data imports

## Method

Detect encoding, delimiter, headers and type conflicts per file.

Stage as text before conversion and retain source row and filename.

Parameterize inserts, record rejects with the exact reason and handle duplicates by a documented key.

Use a transaction in an isolated copy.

Run the batch twice to prove idempotence and supply a rollback plan without touching production.

## Review

Reconcile row counts and totals on a copy. Verify repeat runs do not duplicate records.

## Example request

Load these CSV files into SQLite without losing leading zeros.
