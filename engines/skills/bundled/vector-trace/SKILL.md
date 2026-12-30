---
name: vector-trace
description: "Use when asked to trace supplied scans and line art into editable SVG paths with separate color layers and a source overlay."
license: MIT
---

# Drawing cleanup

## Method

Deskew a copy and isolate the subject.

Trace high contrast shapes with a contour algorithm, retain nested holes using even-odd fills and merge touching regions by color.

Simplify to a measured tolerance.

Use Inkscape to render the SVG at two scales and compare against the scan.

Keep text editable only when verified.

## Review

Compare contours and counters with the original at high zoom and flag uncertain letters.

## Example request

Trace this ink drawing as SVG.
