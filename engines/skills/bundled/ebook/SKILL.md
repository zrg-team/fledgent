---
name: ebook
description: "Use when asked to turn a manuscript into a reflowable EPUB with chapter navigation, metadata, figures and notes."
license: MIT
---

# E-book publishing

## Method

Use heading hierarchy to set chapter breaks.

Normalize relative image paths and language metadata before invoking Pandoc for EPUB 3.

Preserve titles, author credits, alt text and footnote backlinks.

Check the package manifest, spine, navigation and internal fragments.

Use EPUBCheck when available and clearly distinguish structural checks from full validation.

## Review

Validate the file, follow chapter links and reflow at different font sizes.

## Example request

Make an EPUB from these Markdown chapters.
