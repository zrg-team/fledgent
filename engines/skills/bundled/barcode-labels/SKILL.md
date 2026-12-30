---
name: barcode-labels
description: "Use when asked to turn a product export and supplied identifiers into printable label sheets with barcode and shelf text."
license: MIT
---

# Barcode labels

## Method

Read every code as text.

Confirm the symbology, check digit, physical label size, sheet margins, pitch and quiet zones.

Never assign a retail identifier.

Render vectors using a barcode library with ReportLab.

Decode rasterized samples and compare against source IDs.

Provide a calibration strip at actual scale.

## Review

Decode each barcode back to its input, flag missing IDs and print one scale test.

## Example request

Print labels from this inventory CSV on an A4 sheet.
