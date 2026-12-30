---
name: asset-budget
description: "Use when asked to audit a folder of existing GLBs against mobile and desktop size targets. Create alternate copies and a visual comparison."
license: MIT
---

# 3D asset budgets

## Method

Use glTF Transform to inspect geometry and image bytes per asset.

Choose budgets before resizing.

Confirm decoder support before applying compression.

Keep variants separate from inputs.

Validate outputs with Khronos glTF Validator and compare the same cameras and animation times.

List remaining budget failures instead of degrading protected details.

## Review

Compare bytes, materials, animation names and reference views before and after each optimization.

## Example request

Fit these GLBs under 2 MB each.
