# A CV and its letter

## Facts first

`facts.md` holds what is known: one fact for each line, with a number, in the words of the person, with its source. Read
old CVs, certificates and the advertisement, and ask one round of questions for what is missing: what changed because of
the work, how many, how much, since when.

- Every line of the page names its facts with `data-fact="F4 F7"`. The script compares all numbers.
- **Never fill a hole.** No invented numbers, no "excellent communication skills", no rounded years. A gap in the time gets
  its true reason or stays visible. Write `GAP ...` into `facts.md`, and tell the user which gaps are open.
- `data-fact="-"` is for lines that claim nothing: a greeting, a wish.
- Shorten and sort for the job in the advertisement. Use its words where they are true.

## What a person sees in ten seconds

Name, what the person is, the last job with its dates, two or three numbers. So:

- One page up to about ten years of work, two at most. The letter has one page and 200 to 350 words.
- Two lines at the top say what the person does and the best proof. No "motivated team player".
- For each job up to four lines. Each begins with a verb and ends with a result. Older jobs get one line.
- No photo, date of birth, or marital status unless the user wants them or the country expects them. No bars or
  stars for skills: they say nothing and programs can not read them.

## What a program reads

- Real text, one column, no table, nothing important only in a picture. The order in the HTML is the order of reading.
- Dates may stand to the left or right of a job on the same line. Two blocks of running text side by side get mixed.
- A date stays on one line: `white-space: nowrap`, and a column as wide as the longest one, such as `08.2016 to 02.2021`.
- Headings are `h2` with common words: Experience, Education, Skills, Languages. In Vietnamese: Kinh nghiệm, Học vấn, Kỹ
  năng, Ngoại ngữ.
- Letters with wide spaces between them fall apart: "K I N H". Stay under 0.12em.
- Fonts with one file for each weight: Be Vietnam Pro, Spectral, IBM Plex Sans Condensed. Fonts with all weights in one file
  are stored as drawings.
- `look/read.txt` is what the program gets. Read it once from top to bottom.

## The look

It may have character, but it stays quiet: one colour, one or two fonts, large differences in size. The world of the person
gives the idea: a timetable for logistics, a recipe card for a cook, a bill of materials for an engineer. Text of 9.5 to
11 pt, margins of 15 to 25 mm, lines under 100 letters. The CV and the letter have the same head.

## The letter

Three parts: why this job at this place, what of the facts proves it, what comes next. Begin with something that only this
person can say, not with "I hereby apply". Say honestly what is new for the person. `data-file="letter"` on its section
makes a PDF of its own.
