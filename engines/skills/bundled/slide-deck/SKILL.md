---
name: slide-deck
description: Makes slides and presentations as a web page to present and a PDF to send. Use when the user wants a slide deck, pitch deck, presentation, talk, lecture or training slides, or wants a document, a README or notes turned into slides.
license: MIT
---

# Slides

You write all slides in one web page. A script checks them, takes pictures of them and makes the PDF.
The page itself is the presenter: arrow keys, `F` for full screen, `N` for the notes and a clock.

The script needs Node.js 22 and Chrome or Edge. It uses no account and sends nothing anywhere.

This does not make PowerPoint files. Say so when the user asks for one: the PDF opens everywhere, and
the page can be changed by you at any time, but nobody can edit it in PowerPoint.

## Workflow

1. **Find the one message.** Who sits in the room, what do they decide or do afterwards, and how long
   is the talk? One and a half to two minutes for a slide is a good measure. Read the documents that
   the user gives you. Never invent numbers, customers or quotes: write `[NEED: sales 2026]` instead.
2. **Write the headings first.** Each one is a full sentence that says the message of its slide. Read
   alone, one after the other, they must tell the whole story. Show this list to the user, then go on.
3. **Start the page.** `node <this folder>/scripts/deck.mjs new NAME` makes `decks/NAME/index.html`.
4. **Choose a look** that fits the subject: one background, one dark colour, one accent, two fonts.
   Replace those of the template. If the project or the company has colours, use them.
5. **Build the slides.** Vary the layout, because five slides that look the same put people to sleep.
   Tested layouts: [references/layouts.md](references/layouts.md).
6. **Check.** `... deck.mjs check decks/NAME`. Fix or explain every `CHECK:` line.
7. **Look.** `... deck.mjs look decks/NAME` writes `look/sheet.png`. Open it as an image, in a Fledgent
   session with `freehand look decks/NAME/look/sheet.png`. One slide in full size: `--at 3`.
   Judge it with the list below, and repeat steps 5 to 7. Plan for two or three rounds.
8. **Hand over.** `... deck.mjs pdf decks/NAME --notes` writes the PDF and the notes. Name both paths,
   say how to present, and list every `[NEED: ...]` that is still open.

## What to look for

- Does every slide have one thing that the eye goes to first?
- Can you read it from the last row? Body text has at least 32 px, better 40.
- Is there something to see on most slides: a chart, a drawing, a table with one marked cell, a number?
  Three bullets in a row are the exception.
- Do things that belong together line up on the same edges?
- Is the last slide what people should do next? Not "Thank you", not "Questions?".

## The page

- Every `section` directly in `main` is a slide of 1920x1080. For 4:3 use `new NAME --size 1440x1080`.
- `<div class="notes">` in a slide holds what the speaker says. It is never on the screen or in the PDF.
- `data-step` on an element lets it wait for the next key. In the PDF everything is there. Use it when
  the order matters, not as decoration.
- `data-number` is filled with the number of the slide. `data-minor` marks small print such as sources.
- Draw charts and pictures as inline SVG, so that they stay sharp. A chart needs its values, its unit
  and its source. Bars start at zero.
- Fonts: the ones on this computer, or a file next to the page with `@font-face`. Keep pictures in the
  folder, too, and only use those that the user gave you or that you may use.
- No animation. It is lost in the PDF.
