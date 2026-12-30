---
name: searchable-scans
description: "Use when asked to turn scanned PDFs and photographed pages into searchable copies with a text layer and a list of uncertain pages."
license: MIT
---

# Searchable scans

## Method

Check for existing text, signatures and rotated or mixed-language pages first.

Use Tesseract language packs matching the content.

With PyMuPDF or OCRmyPDF process only pages that need OCR, retain image coordinates and avoid duplicate text layers.

Keep page-numbered text and a confidence review list.

Compare selected words and numeric fields visually.

## Review

Preserve page order and count. Confirm that known names and Vietnamese accents can be found.

## Example request

Make this Vietnamese scan searchable.
