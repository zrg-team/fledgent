---
name: course-kit
description: Makes a small course from a topic or from documents, with lessons, drawings, questions that explain every answer, and flash cards that come back at the right time, plus a file for Anki. Use when the user wants to learn or teach something, prepare for an exam, train new colleagues, or turn a text, a book chapter or notes into lessons, a quiz or flash cards.
license: MIT
---

# Courses that stay in the head

You write the lessons in one web page. A script adds the frame: one lesson at a time, questions, cards
with spaced repetition and a memory of what is done. It checks questions and cards for the mistakes
that generated courses have, and takes pictures. The result opens with a double click.

The script needs Node.js 22 and Chrome or Edge. It uses no account and sends nothing anywhere.

## Workflow

1. **Know the learner.** What do they know already, what do they want to be able to DO, by when? Take
   it from the request and the documents. Ask once if the level could be anything.
2. **Collect the facts first** in `courses/NAME/facts.md`: each one with its source, opened and read by
   you. From the user's own documents, name file and page. What you can not find stays out.
3. **Plan.** Four to seven lessons, each with one idea and one thing that people can do afterwards. The
   first one gives a success within three minutes. Show the list, then go on.
4. **Start the page.** `node <this folder>/scripts/course.mjs new NAME` makes `courses/NAME/index.html`.
5. **Write the lessons.** 100 to 400 words each. How: [references/teaching.md](references/teaching.md).
6. **Check.** `... course.mjs check courses/NAME`. Fix or explain every `CHECK:` line.
7. **Look.** `... course.mjs look courses/NAME` writes `look/sheet.png`. Open it as an image, in a
   Fledgent session with `freehand look courses/NAME/look/sheet.png`. Plan for two or three rounds.
8. **Prove the content.** Go through every fact, right answer and card once more against `facts.md`, as
   if a stranger had written them. Do calculations again in another way.
9. **Hand over.** `... course.mjs build courses/NAME` writes one HTML file and `NAME-anki.txt`. Name
   both, the time it takes, what it leaves out, and what is less certain.

## The page

```html
<main data-id="tides">
  <section data-minutes="4" data-source="https://… https://…">
    <h1>The Moon pulls the sea twice</h1>
    <p>…</p>
    <figure><svg role="img" aria-label="…">…</svg><figcaption>…</figcaption></figure>
    <div data-quiz>
      <p>The question</p>
      <ul>
        <li data-why="Why someone thinks so, and what is wrong with it">…</li>
        <li data-right data-why="Why it is right">…</li>
        <li data-why="…">…</li>
      </ul>
    </div>
    <dl data-cards><dt>Front</dt><dd>Back</dd></dl>
  </section>
</main>
```

- Every `section` directly in `main` is a lesson. `data-source` holds the addresses of its sources.
- Questions stand where they are needed, also in the middle. Exactly one choice has `data-right`.
- Cards are collected from all lessons. They wait until their lesson is finished.
- Own scripts and `<canvas>` are welcome: a slider that changes a curve teaches more than a paragraph.
  Put them after `course.js`, and give the element `data-picture` so that it counts as one.
- The buttons speak English, Vietnamese, German, French and Spanish, by `lang`. For other languages set
  `data-words='{"next":"…"}'` on `main`, with the names from `course.js`.
- The look: set `--brand`, `--paper`, `--card`, `--ink`, `--head`, `--text` and the others from
  `course.css` in the page, each with `light-dark()`. Take them from the subject. Do not change
  `course.css` or `course.js`: they are replaced by the script.

## Say it when it matters

Progress is kept in the browser of the learner. Another browser starts from the beginning, and Anki is
the safe place for cards. For health, law and money, a course explains and does not advise.
