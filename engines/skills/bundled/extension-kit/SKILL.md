---
name: extension-kit
description: Builds browser extensions for Chrome and Edge (Manifest V3) without a build step, loads them in a real browser and tries them out with real clicks. Use when the user wants a browser extension or add-on, a popup, side panel or new tab page, a button on a website, or to hide, mark, save or change something on websites that they visit.
license: MIT
---

# Browser extensions

You write a folder with plain files that Chrome and Edge load as it is. A script checks the rules,
loads the extension in a real browser with an empty profile, uses it like a person, and packs it.

The script needs Node.js 22 and Chrome or Edge. It uses no account and sends nothing anywhere.

## Workflow

1. **Understand the job.** On which websites, at what moment, and what is different afterwards? Ask only
   what you can not decide yourself, once. For a website that needs a login, ask the user for a saved
   page or for the piece of HTML. Do not guess how a page is built.
2. **Choose the smallest form.** [references/parts.md](references/parts.md) has the parts, what each one
   may do, and the permission that costs the least trust.
3. **Start.** `node <this folder>/scripts/ext.mjs new NAME` makes `extensions/NAME`, a small extension
   that works. Replace what it does, its look and its words.
4. **Draw `icon.svg`**, then `... ext.mjs icons extensions/NAME`. One shape, readable at 16 pixels.
5. **Build the shortest useful version.** It does its one job after one click, or by itself.
6. **Write `test/steps.txt`** with a page that stands in for the real one:
   [references/testing.md](references/testing.md).
7. **Check.** `... ext.mjs check extensions/NAME`. Fix or explain every `CHECK:` line.
8. **Try.** `... ext.mjs try extensions/NAME`. It stops at the first step that fails, with a picture.
9. **Look.** `... ext.mjs look extensions/NAME` writes `look/sheet.png` with its pages and the pictures
   of your steps. Open it as an image, in a Fledgent session with `freehand look FILE`. Plan for three
   rounds.
10. **Hand over.** Tell the user how to load it (below), which permissions it has and why, and what you
    could not try, such as a website behind a login. `... ext.mjs pack` makes a ZIP file for others.

## How the user loads it

1. Open `chrome://extensions`, in Edge `edge://extensions`.
2. Turn on "Developer mode".
3. "Load unpacked", then choose the folder `extensions/NAME`. The folder has to stay where it is.
4. After a change: the round arrow on its card, then load the website again.

Putting it into the Chrome Web Store is up to the user: it needs their developer account, a one-time
fee and a privacy text. Offer to write the texts. Never ask for the login.

## What to look for

- Does the popup answer at first sight, without a click? People open it for one thing.
- Does it say what to do on a page where it can not work?
- On a website: does it look as if it belongs there, in a light and in a dark page? Does it stay out of
  the way of the menu, the cookie notice and the chat button?
- Does the website still work when the extension finds nothing?
- Is it calm? No badge, sound or notification that nobody asked for.
- Colour, type and shapes come from its job. No violet gradient, no emoji as icons.

## Rules

- Ask for the smallest permission. `activeTab` with a click needs no warning at all. Never `<all_urls>`
  when the websites can be named.
- All code is in the folder. Nothing is loaded from the internet, no `eval`, no script inside HTML.
- Text from websites goes in with `textContent`. A website can write anything it likes.
- What the extension reads stays on the computer. If it has to send something, the user decides that
  first, and it says so in the popup.
- No passwords, no reading of messages or forms that the job does not need, no going around a paywall,
  a login or the rules of a website. No clicks or posts in the name of the user that they did not start.
- Nothing pretends to be from Google, the bank or the website.
