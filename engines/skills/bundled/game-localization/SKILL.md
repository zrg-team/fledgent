---
name: game-localization
description: "Use when asked to compare game strings across languages. Flag missing keys, broken variables and labels that may overflow."
license: MIT
---

# Game translation QA

## Method

Map the source language, target languages and keys before reading values.

Keep contexts, plural forms, hotkeys, escapes and rich text tags intact.

For simple CSV tables run the bundled checker described below.

Parse nested formats with their own grammar.

Give each proposed correction a separate column.

A length ratio alone cannot prove clipping.

For UTF-8 CSV with a key column followed by the source and translations, run `python scripts/check.py strings.csv` from this skill folder. Exit 1 reports findings, 2 indicates invalid input. Review plural and rich-text formats separately.

## Review

Test {player}, two repeated variables and Vietnamese diacritics. Confirm overflow only in a rendered view.

## Example request

Check this English and Vietnamese game CSV for missing variables.
