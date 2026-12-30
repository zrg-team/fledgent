---
name: desktop-app
description: "Use when asked to build a desktop project with native file dialogs, app settings and a local package for a named target system."
license: MIT
---

# Desktop apps

## Method

Check the Rust toolchain, Tauri version and platform webview prerequisites.

Keep frontend state separate from narrow typed commands.

Scope file access to explicitly chosen paths and handle canceled dialogs.

Write settings atomically in the app data directory.

Test open, edit, save and reopen with temporary files.

Build locally for the host only and never sign or distribute by default.

## Review

Install in an isolated test environment, save and reopen a sample file. State signing and distribution limits.

## Example request

Build a desktop Markdown notebook.
