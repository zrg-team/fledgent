---
name: web-tool
description: Builds small tools as one HTML file that opens with a double click and works offline, and tries them out with real clicks and typing. Use when the user wants a calculator, planner, tracker, converter, checklist, timer, quiz, form, generator or another small app for themselves, their team or their customers, without a server or an account.
license: MIT
---

# Small tools in one file

You write one HTML file. It opens with a double click, works without the network, and can be sent by
e-mail. A script checks it, uses it like a person with real clicks and keys, and takes pictures.

The script needs Node.js 22 and Chrome or Edge. It uses no account and sends nothing anywhere.

## Workflow

1. **Understand the job.** Who uses it, on what device, how often, and what do they do with the result?
   Write the one sentence that the tool must make true: "After dinner everyone knows what they owe".
   Ask only what you can not decide yourself, once.
2. **Work the rules out first.** For everything that is calculated, write three examples by hand with
   their results, one of them odd: zero, a rest in cents, a leap year, an empty list. They become steps.
3. **Start the page.** `node <this folder>/scripts/tool.mjs new NAME` makes `tools/NAME/index.html` and
   `steps.txt`. The page shows how data is kept. Replace its look, its words and its layout.
4. **Build the shortest useful version.** The main action works within ten seconds, without reading.
5. **Write the steps.** `steps.txt` holds what a user does and what they must then see, with your three
   examples. All words: [references/steps.md](references/steps.md).
6. **Check.** `... tool.mjs check tools/NAME`. Fix or explain every `CHECK:` line.
7. **Try.** `... tool.mjs try tools/NAME`. It stops at the first step that fails and takes a picture.
8. **Look.** `... tool.mjs look tools/NAME` writes `look/sheet.png` with a desktop, a dark one, a phone
   and the pictures of your steps. Open it as an image, in a Fledgent session with
   `freehand look tools/NAME/look/sheet.png`. Judge it with the list below. Plan for three rounds.
9. **Hand over.** The path, what it does in one sentence, where the data is, and one idea what next.

## What to look for

- Is the result the largest thing on the page? It is why people open the tool.
- Does it show something useful before the first input: an example, a sensible start value?
- Can a wrong input happen at all? A choice is better than a text, a limit better than an error.
- Does a mistake cost one click? Undo is better than "Are you sure?".
- Does every number have its unit, and is it written as in the language of the user?
- Does it look like it was made for this one job? Take colour, type and shapes from its world: a
  receipt, a workout board, a seed bag. No grey boxes, no violet gradient, no emoji as icons.
- Is it as good on the phone with one thumb?

## Rules for the file

- Everything is inside: styles, script, icon, pictures as `data:`. No library unless it is small,
  needed, licensed for it and pasted in with its licence. No React and no build step.
- **Data.** `keep()` in the template saves in the browser and gives the user a file. Leave both in: a
  browser can forget what a page from the disk has stored. Say where the data is.
- Show what users typed with `textContent`, never with `innerHTML`.
- Money is counted in whole cents. Dates without a time are text such as `2026-12-28`, because
  `new Date()` can move them by a day. Format with `Intl`, and let people type 1,5 as well as 1.5.
- Every field has a label. Everything works with the keyboard. Colours exist for light and dark.
- Never ask for a password, a card number or an API key, and say so when a tool would need one.
- For health, tax and law: name the source and the year of each rule on the page, and say that it is
  no advice.

## When one file is not enough

Data that several people change at the same time, reminders while the page is closed, and payments
need a server. Say so before you build, and offer what works without: a file that people pass on.
