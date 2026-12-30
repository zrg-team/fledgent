---
name: photo-scan
description: "Use when asked to reconstruct a textured object from overlapping photos and show where more coverage is needed."
license: MIT
---

# Photo to 3D scan

## Method

Review sharpness, repeated frames and overlap.

Check available memory, disk and GPU support before dense reconstruction.

Use Meshroom to recover cameras and inspect sparse coverage first.

Mask stationary backgrounds in turntable sets.

Retain camera data and image attribution.

If alignment fails return the coverage report and specific reshoot angles instead of an invented mesh.

## Review

Measure a known distance, inspect holes and flag estimated scale.

## Example request

Check these shoe photos before starting a scan.
