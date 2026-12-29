# The report

Write `audit/NAME/findings.json`. Then `site.mjs report NAME` puts it together with all measurements
into `audit/NAME/report.html`, one page that works without the network.

```json
{
  "lang": "en",
  "site": "bakery.example",
  "date": "28 December 2026",
  "headline": "Fast, but on a phone nobody finds the opening hours",
  "verdict": "Two sentences: what works, and what costs this website visitors.",
  "findings": [
    {
      "title": "The opening hours are below four screens of pictures",
      "why": "Most people open this page on the way to the shop. They have to scroll for 9 seconds.",
      "where": "index.html:42, start page on a phone",
      "effort": "10 minutes",
      "sure": "high, seen on both phones sizes",
      "change": "<p class=\"hours\">Today until 6 pm</p>  directly below the name",
      "picture": "look/home-phone.png",
      "box": [16, 2210, 358, 120],
      "after": "look/home-phone-after.png",
      "afterBox": [16, 96, 358, 40]
    }
  ],
  "small": ["The year in the footer is 2023."],
  "open": ["The shop behind the login."],
  "words": { "check": "Website check" }
}
```

- `picture`, `box`, `after`, `afterBox`, `sure`, `where`, `small`, `open` and `words` are optional.
- `box` is left, top, width and height in the picture. `walk` prints it for everything it finds.
- English and Vietnamese are built in for the labels. For other languages give all of `words`, with the
  names from `report.html`.

## Which findings come first

Order them by what they do to visitors, not by the number of a tool:

1. Something does not work: a dead button, a form that loses text, a page that does not open.
2. People do not understand what this is, or do not find what they came for.
3. Some people can not use it at all: no keyboard, no label, text that can not be read.
4. It is slow enough that people leave: the largest content after more than 4 seconds on a phone.
5. Search and sharing: no title, no description, wrong picture.
6. Everything else goes into `small`.

At most seven. Five times the same mistake is one finding.

## A good finding

- The title says what a visitor meets, not what a tool calls it. "The menu can not be opened with the
  keyboard", not "aria-expanded missing".
- The change is exact: the file and line, the old and the new code, or the words for the person who
  looks after the website.
- It says how you know: seen in the picture, measured three times, or read in the code.

## Numbers with care

- Good for real visitors: largest content within 2.5 s, layout moves at most 0.1, an answer to a click
  within 200 ms. The last one can not be measured here. The blocked time only points to it.
- Differences of up to five points between two runs are chance.
- A page on `localhost` has no network. Its speed says little about the website on the internet, only
  about the size of pictures and scripts. Say so.
- What Google shows real visitors is at https://pagespeed.web.dev. The user can open it there.

## Old advice that is no longer true

Look it up at developers.google.com/search/docs before you recommend it. For example: questions and
answers marked up for search are no longer shown there, a file `llms.txt` is not used by Google, and
keywords in a `meta` line have had no effect for many years.
