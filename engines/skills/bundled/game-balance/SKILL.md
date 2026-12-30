---
name: game-balance
description: "Use when asked to turn progression tables into a simulator with editable costs and rewards. Show typical and slow unlock times."
license: MIT
---

# Game balance lab

## Method

Separate starting resources, income, costs, caps and unlock gates.

Implement the original ledger first.

Cap the number of turns, track unfinished runs separately and report the median and 90th percentile among completed runs.

Vary one rule at a time and label behavior assumptions separately from observed sessions.

## Review

Run the same seeds across changes, hand-check one case and count players who never unlock the item.

## Example request

How many runs until the first upgrade at these prices?
