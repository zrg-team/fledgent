---
name: sheet-kit
description: Builds and repairs Excel files (.xlsx) with live formulas, and proves that they calculate correctly without Excel. Use when the user wants a budget, a price calculation, a business plan, a loan or project plan, an invoice list, a tracker, a report as a spreadsheet, or wants to know what is wrong with an Excel file they have.
license: MIT
---

# Excel files that calculate

You build the file with a short Python script and openpyxl. `book.py` then calculates every formula,
finds the mistakes that make a spreadsheet wrong without anybody noticing, changes inputs to see that
the results follow, and draws the sheets, so that you can look at them.

It needs `uv`, which brings Python and two packages once (about 60 MB). No Excel, no account, and
nothing is sent anywhere. The command is always:

```
uv run --no-project --python 3.13 --with openpyxl==3.1.5 --with formulas==1.3.4 python -W ignore <this folder>/scripts/book.py COMMAND FILE.xlsx
```

## Workflow

1. **What is decided with it?** Name the two or three numbers at the end that somebody will look at.
   Everything else is there to explain them.
2. **List the inputs** with value, unit and where each one comes from. What the user did not give is an
   assumption: mark it `assumption` next to the cell, and list it at the end. Never invent sales,
   prices or rates and present them as facts.
3. **Work it out once by hand** or in plain Python for one month or one row. This is the number that the
   file has to hit.
4. **Build it** with a script that you keep, `build_NAME.py`. Layout and formulas:
   [references/models.md](references/models.md).
5. **`check`.** Fix or explain every `CHECK:` line.
6. **`try`** at least three changes, one of them extreme: `try FILE.xlsx "Inputs!B3=0" --show
   "Result!B4"`. Results move in the right direction, and nothing turns into an error.
7. **`values`** stores all results in the file. Without this step a phone, a preview or another program
   shows empty cells. Do it last, after every new build.
8. **`look`** writes `look/NAME.png` and a page. Open the picture, in a Fledgent session with
   `freehand look look/NAME.png`. Would somebody who sees it for the first time find the result within
   five seconds? Charts are in the file, but not in this picture.
9. **Hand over.** The path, the result in one sentence, the inputs to play with, every assumption, and
   that you have not opened it in Excel itself.

## An existing file

- Work on a copy, `NAME-new.xlsx`, and never overwrite the file of the user.
- openpyxl loses pictures, some charts, pivot tables, form buttons and macros. Look for them first. If
  the file has them, change only what you must, say what would be lost, or give instructions instead.
- Start with `check` and explain in plain words what is wrong, in which cell, and what it did to the
  result. Repair after that, and show the result before and after.

## Good to know

- A formula that this program can not calculate is named by `check`. It can still be right in Excel.
- Use functions that every version has: `INDEX` with `MATCH` instead of `XLOOKUP`, `SUMIFS`, `IFERROR`
  only where an error is expected. Write them in English with commas. Excel translates them.
- 5,000 formulas take about a minute.
- Money, tax and loans: name the rule and its year. It is a calculation, not advice.
