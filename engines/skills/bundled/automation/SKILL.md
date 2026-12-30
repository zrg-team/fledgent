---
name: automation
description: "Use when asked to connect a trigger, transformations and actions into an importable workflow with sample inputs, explicit failure paths and retries."
license: MIT
---

# Workflow automation

## Method

Map trigger, transformations and effects.

Use node types matching the target n8n version.

Export inactive JSON with no credentials or real destinations.

Put a manual fixture trigger and a dry-run branch before any external write.

Include a stable event ID, bounded retries and an error output.

Validate connections and distinguish a simulated replay from a real n8n import.

## Review

Replay the same event twice and simulate a failure. Use mock destinations and keep live triggers disabled.

## Example request

Turn a new order into a draft packing list.
