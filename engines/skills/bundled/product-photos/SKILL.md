---
name: product-photos
description: "Use when asked to export a whole product catalog at multiple aspect ratios with protected labels, consistent padding and filenames keyed by SKU."
license: MIT
---

# Product photo sets

## Method

Read EXIF orientation before measuring.

Use Sharp to rotate and convert copies.

Identify protected subject bounds and prefer padding to cropping a label.

Render a small sample first.

Record original dimensions, output path, fit mode and byte count in a manifest.

Keep SKU strings intact, including leading zeroes.

## Review

Check every SKU, preserve the original files and surface crops that cut off the product.

## Example request

Make square and portrait copies of these shop photos.
