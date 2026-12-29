---
name: logo-kit
description: Designs logos, app icons, favicons and icon sets as clean SVG, tests them small, dark and in one colour, and exports every file that a website or an app needs. Use when the user wants a logo, a wordmark, a favicon, an app icon or a set of matching icons.
license: MIT
---

# Logos and icons

You draw in SVG by hand. A script tests the drawing, shows it where it will be used, and makes the
files. It needs Node.js 22 and Chrome or Edge, uses no account and sends nothing anywhere.

## A logo

1. **Ask one round of questions** if the answers are not there: what the name stands for, who should
   feel spoken to, where it will be seen first, and what it must not look like.
2. **Find three ideas that differ in kind**, for example a letter with a twist, a sign for what the
   product does, and pure lettering. Write one sentence for each. Leave out what everybody in the
   field uses: globes, light bulbs, swooshes, brains, sparkles, a gradient from violet to blue.
3. **Draw them in black** as `brand/a.svg`, `b.svg`, `c.svg`. How to build them:
   [references/drawing.md](references/drawing.md).
4. **Test and look.** `node <this folder>/scripts/logo.mjs sheet brand/a.svg brand/b.svg brand/c.svg`
   writes `brand/sheet.png`. Open it as an image, in a Fledgent session with
   `freehand look brand/sheet.png`. Fix or explain every `CHECK:` line. Two or three rounds are normal.
5. **Show the three to the user and stop.** Say what each one is good at and which one you would take.
   The user chooses. Go on only then.
6. **Colour and lettering** for the chosen one. Then the versions: sign alone, sign with the name, one
   colour, and one for dark backgrounds if the first one disappears there.
7. **Make the files.** `... logo.mjs kit brand/sign.svg --name "Name" --background "#14532d"` writes
   the favicon, the app icons, a manifest, a large picture, the lines for `<head>` and `preview.html`.
   Give the user the path of the preview first.

## Lettering

`... logo.mjs letters "Name" --font C:/Windows/Fonts/georgiab.ttf --out brand/name.svg` turns letters
into a path. Never leave `<text>` in a logo, because other computers have other fonts. Then change
something, so that it is not just a typed word: join two letters, cut one, change the space between them
with `--spacing -4`.

Fonts are in `C:/Windows/Fonts`, `/System/Library/Fonts` and `/Library/Fonts`, or `/usr/share/fonts`.
Say which font it is. Its licence must allow logos: fonts under the Open Font License do.

## A set of icons

1. Write the rules first: size of the box, thickness of the lines, round or square ends, corners.
   A good start is `viewBox="0 0 24 24"`, lines of 2, round ends, drawing between 3 and 21.
2. Draw the hardest three icons first. If they look like one family, draw the others.
3. `... logo.mjs icons icons/` shows all of them side by side and names those that differ.
4. Use `stroke="currentColor"`, so that the colour comes from the page.

## What to look for

- Can you still name it at 16 pixels, and does it work in one colour?
- Would somebody draw it from memory after seeing it for five seconds?
- Is it in the middle for the eye? A triangle or a play sign has to move towards its point.
- Does it still stand out next to four others in a row of app icons?

## Honest limits

You cannot know whether a similar logo is a registered trademark. Say so once when you hand over, and
recommend a search before the user prints or registers it. Never copy or imitate a known brand.
