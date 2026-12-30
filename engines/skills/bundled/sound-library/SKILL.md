---
name: sound-library
description: "Use when asked to organize existing samples into a searchable audition page with tags, waveform previews, duration and source credits."
license: MIT
---

# Sound library

## Method

Use ffprobe to extract duration, channels, sample rate and available tags.

Store normalized relative paths in SQLite or CSV.

Generate waveform thumbnails without changing the sources.

Separate verified metadata from suggested tags.

Mark possible duplicates using duration and confirm equality by content.

Never infer a license from a filename.

## Review

Compare index count with the input files. Report unreadable samples and missing attribution.

## Example request

Catalog the WAV files in this folder.
