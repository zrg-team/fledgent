---
name: page-kit
description: Designs pages of a fixed size and exports them ready to post, print or send. Makes social media carousels and stories as PNG and PDF, posters, flyers, menus and invitations as a print PDF with bleed and crop marks, and a CV with a cover letter that recruiting programs can read. Use when the user wants a carousel, slides for Instagram or LinkedIn, a poster, a flyer, a menu, an invitation, a CV, a resume or a cover letter.
license: MIT
---

# Pages to post, print and send

You design each page in one HTML file. A script measures it, takes pictures of it and makes the final files.

The script needs Node.js 22 and Chrome or Edge. It uses no account and sends nothing anywhere. Only `font` and
`fonts --all` load something: free fonts from the Google Fonts repository on GitHub, each compared with a checksum, 64 KB to
1.6 MB for one, 10 MB for all, kept in `~/.cache/fledgent-fonts`.

## Workflow

1. **Get the content right.** Who sees it, where, and what should they do then? Take dates, prices and names from the
   user. Never invent them: write `[NEED: price]`. Read the guide for the kind of page:
   - carousel or story: [references/carousel.md](references/carousel.md)
   - CV and letter: [references/cv.md](references/cv.md). It starts with a file of facts.
   - paper: the end of [references/layouts.md](references/layouts.md) and of [references/printing.md](references/printing.md)
2. **Name a style.** Read [references/styles.md](references/styles.md), and choose era, school and printing technique with a
   reason that comes from the subject. Offer three clearly different directions in one sentence each. Go on with the best
   one unless the user wants to choose.
3. **Start the page.** `node <this folder>/scripts/page.mjs new NAME --format carousel` makes `pages/NAME/`.
   Formats: `carousel`, `carousel-tall`, `carousel-square`, `story`, `cv-a4`, `cv-letter`, or `poster-`, `flyer-`, `menu-`,
   `invitation-` with `a2 a3 a4 a5 a6 dl square letter tabloid`, such as `poster-a3`. `--landscape` turns the paper.
   **The template is a grey skeleton.** Nothing of its look may be left at the end.
4. **Choose the font.** `... page.mjs fonts "Your title"` writes `pages/fonts.png`: all fonts here that have these letters.
   `... page.mjs font pages/NAME "Archivo"` puts a free one next to the page, with all Vietnamese letters.
5. **Design.** One idea for each page, one thing that is much larger than all others. Bones:
   [references/layouts.md](references/layouts.md). Ink, grain, dots and cuts: [references/printing.md](references/printing.md).
   Draw the picture yourself as SVG, with a small script in the page if it has many parts.
6. **Check.** `... page.mjs check pages/NAME`. Fix or explain every `CHECK:` line.
7. **Look.** `... page.mjs look pages/NAME` writes `look/sheet.png`. Open it as an image, in a Fledgent session with
   `freehand look pages/NAME/look/sheet.png`. `--at 2` shows one page in full size. `--real` shows the pages as people meet
   them: in a feed and a profile, on a wall, in grey, with the cut, or as a recruiting program reads them.
   Judge with the list below. Three or four rounds are normal, and the first one is never good enough.
8. **Make the files.** `... page.mjs export pages/NAME` writes `out/`. Tell the user which file is for what, what you
   invented or assumed, and which `[NEED: ...]` are open.

## What to look for

- Cover the words: does the picture still say what it is about? Cover the picture: do the words work?
- Would anybody believe that this was printed in the named style, or is it only a colour scheme?
- Where does the eye land first, second, third? If you can not say it, something is too similar in size.
- Do edges line up? Is anything nearly aligned, nearly the same size, nearly touching?
- Are drawings right in detail: hands, wheels, letters with marks, what is in front of what?
- Would you hang it up, save it, or stop for it? If not, change the idea, not the colour.

## The page

```html
<main data-size="297x420mm" data-kind="print" data-style="Swiss style, Zurich 1960, two-ink offset">
  <svg data-thread>...</svg>
  <section>
    <svg data-bleed>...</svg>
    <h1><span data-fit>Low</span><span data-fit>notes</span></h1>
    <p data-minor>Small print</p>
  </section>
</main>
<script src="pages.js"></script>
```

- Every `section` directly in `main` is one page. Slides count in px, paper in mm. In a `section` with
  `container-type: size`, `cqw` is a hundredth of the width.
- `data-bleed`: 3 mm larger than the page on all sides, for everything that touches the edge. An SVG with it counts
  in the unit of the page, from the corner of the page.
- `data-thread`: one drawing that runs through all pages. `x` goes on from page to page.
- `data-fit`: a line of letters that gets as large as its parent is wide. `data-fit="0.6"` for a part of it.
- `data-minor`: small print or letters that are only picture. `data-number` and `data-count` are filled in.
- `data-file="letter"`: these pages become a PDF of their own.
- Wrap scripts in the page in `{ }`, and use random numbers with a fixed seed.
- Photos only from the user, saved in the folder. For paper they need 300 dpi at their printed size.

## Honest limits

- PDFs are RGB, and printers use other inks. Say so, and name colours that will change. Bleed and marks are right.
- The colours, dates and prices of a page are worth a second look by the user before 500 copies are printed.
- Never use the logo, mascot or style of a brand that is not the user's. Draw no real people.
