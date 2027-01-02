# Evals

A test says whether something works. An eval says **how well**: whether a search finds the right note, whether it is still fast with 100 projects, what an open page costs. Run one before and after a change and compare.

```sh
npm run build
npm run eval                            # the list
npm run eval memory-search              # one of them
npm run eval memory-search -- --save    # with an option of its own
```

| Eval | Question | Needs | Takes |
| --- | --- | --- | --- |
| [`memory-search`](#memory-search) | Does a search find the right note? | The build | 3 s |
| [`memory-speed`](#memory-speed) | Is the memory fast with 100 projects and 16,000 notes? | The build | 40 s |
| [`memory-same`](#memory-same) | Do two versions of the memory program do the same? | An older `fledgent-memory` | 10 s |
| [`pages`](#pages) | What does a page cost while nobody touches it? | Chrome | 50 s |
| [`instructions`](#instructions) | Where does an instruction end up in what a client sends to its model? | The clients | 30 s |
| [`browser`](#browser) | Does a session still reach the browser of its client? | The build, the clients and your browser | 3 min |
| [`optimization`](#optimization) | How much smaller do the two optimizations make a request, and does everything still work? | The build and the clients | 3 min |
| [`storage`](#storage) | Where is a team kept best, and what would vectors cost? | Rust | 40 s |
| [`team`](#team) | Do roles and rules change an answer? | The build, and with `--ask` a client | 1 min, or 9 min |

They ask the real programs of the app in a made-up home, which is deleted afterwards. **No eval changes your memories, sessions or settings or needs an API key.** Only `team` and `browser` ask a model, on your plan and only with `--ask`. They do not run on GitHub: most of their numbers only mean something next to another run on the same computer.

## memory-search

48 made-up notes of one project, and 600 more about the same things as rivals. The questions are of three kinds:

- **30 easy ones** have at least one word of the note: *release friday*, *can I release the app on friday*.
- **46 hard ones** have other words or another language: *mute audio* for the note *The app never plays a sound*, or *phông chữ* for a note in English about fonts.
- **12 without an answer.** A good search finds nothing.

Each hard question also exists in the words of an agent. A small model wrote them from the question alone and never saw the notes: *mute sound audio silent off*. The other way round, a small model wrote **search words** for each note and never saw the questions. They stand in the head of a note:

```yaml
search: mute, audio, beep, silent, âm thanh, tắt tiếng
```

So often an agent has the right note among the first three, and in brackets among the twelve that it gets, on December 31, 2026:

| | Easy | Hard | Hard, by an agent | Finds something without an answer |
| --- | --- | --- | --- | --- |
| **48 notes** | 30 of 30 | 15 of 46 | 41 (42) of 46 | 2 of 12 |
| … with search words | 30 | **45** | **46** | 7 |
| **648 notes** | 30 | 14 | 40 | 2 |
| … with search words | 30 | **34 (39)** | **45** | 8 |
| Until 0.16, every word had to be in the note | 12 to 13 | 0 | 0 | 0 |

`--save` keeps the numbers in `results.json`, and the next run shows what has changed. They are the same on every computer. `tests/memory.test.mjs` fails when a change makes them worse.

### Search words from a real model

**Optimize** asks your client for search words for older memories. This writes the same question about the 48 notes, and then uses the words of an answer instead of the saved ones. Any model can answer it, and nothing is saved:

```sh
npm run eval memory-search -- --question question.txt
npm run eval memory-search -- --answer answer.txt
```

`--language Deutsch` asks for words in German, too. Without it, it is Vietnamese. The smallest Claude model answered once, on December 31, 2026. So often the right note was among the first three:

| | Easy | Hard | Hard, by an agent | Finds something without an answer |
| --- | --- | --- | --- | --- |
| 48 notes | 30 of 30 | 44 (45) of 46 | 46 of 46 | 7 of 12 |
| 648 notes | 30 | 33 (38) | 44 | 7 |

### Your own notes

Made-up notes are short and tidy, and real ones are not. Put questions about your own into `memory-search/private/own.json`. **Git ignores this folder.** The eval works with copies and only shows numbers:

```json
{
  "notes": "C:/Users/me/.claude/projects/C--work-shop/memory",
  "questions": [{ "typed": "reduce RAM", "agent": "memory usage RAM low", "right": ["memory-use-low"] }],
  "search": { "memory-use-low": "RAM, leak, footprint, bộ nhớ" }
}
```

### Would vectors find more?

`vectors.py` asks the same questions with a model on this computer. It is the only part in Python, and the app does not use it:

```sh
uv run evals/memory-search/vectors.py bekko
```

| Among the first three | Any word | And search words | By meaning | Search words and meaning |
| --- | --- | --- | --- | --- |
| 48 notes, 46 hard questions | 15 | **45** | 40 | 45 |
| 648 notes, 46 hard questions | 14 | **36** | 29 | 40 |
| 648 notes, the same by an agent | 39 | **43** | 36 | 45 |
| 78 real notes, 40 questions | 14 | **30** | 29 | 35 |
| 78 real notes, the same by an agent | 36 | **40** | 39 | 40 |

*By meaning* and *Search words and meaning* are the better one of two models, Granite 97M R2 and Bekko a8m. **Search words bring most of it, without a model.** Vectors add a little for people who type, and nothing for agents, who already search with several words. A model would add about 130 MB to the app, and 175 to 420 MB of memory while it is loaded.

## memory-speed

100 projects with 60 notes each, and 10 members with 10 notes of their own. An agent starts a new program for each question, so the command counts most. More with `--projects`, `--notes`, `--members` and `--own`.

| Middle of several runs, December 31, 2026 | |
| --- | --- |
| `freehand memory find WORDS` | 130 ms, was 430 |
| `freehand memory NAME` | 125 ms, was 380 |
| A search in one project, by the program that stays open | 6 ms |
| A search in all projects | 57 ms, the first one 560 ms |
| Memory of that program | 74 MB |

## memory-same

Gives two versions of the memory program the same 275 questions and changes, each in a fresh copy of the same memories, and compares every answer and every file afterwards. Use it after work on the inside of the program that nobody should notice:

```sh
cp dist/fledgent-memory.exe old.exe     # before the change
npm run eval memory-same -- --old old.exe
npm run eval memory-same -- --old old.exe --skip find,search    # answers that are meant to be different
npm run eval memory-same -- --old old.exe --without near        # a part of the answers that is new
```

`--seed 2` makes other changes, and `--members 0` leaves out the team, which a version before 0.17 does not know.

## pages

Opens each page of the main menu in Chrome with 100 projects and measures the processor time while nobody touches it. 100 ms/s is a tenth of one processor core. The limits are in [PERFORMANCE.md](../docs/PERFORMANCE.md#budgets).

| ms/s, December 31, 2026 | Before the repair | Now |
| --- | --- | --- |
| Projects | about 480 | 51 |
| The search, opened over Projects | 981 | 58 |
| All other pages | | 13 to 37 |

**The mascots do something else at each time of day.** At night they sleep, and the page of all projects takes 34 ms/s. In the evening they move most. So the eval sets the clock of the page to an evening, and its numbers do not depend on when you start it. `--at 2026-12-31T10:00` chooses another time.

## instructions

The three clients put the same text into different places, and a model follows some of them more than others. This starts the real clients with a stand-in for the model and reads what they send:

| Client | Text of a member | `AGENTS.md`, `CLAUDE.md` | Another text in a continued session |
| --- | --- | --- | --- |
| Claude Code 2.1.358, `--append-system-prompt` | System prompt, at the end | Message of the user | The old one stays. With `--system-prompt-snapshot off` only the new one is there |
| Codex 0.180, `developer_instructions` | Message of the developer | Message of the user | The old one stays |
| OpenCode 2.6.7, a file in `instructions` | System prompt, at the end | System prompt, at the end | The old one stays, and the new one comes as a message of the user |
| OpenCode 2.6.7, the prompt of an agent | System prompt, at the start | System prompt, at the end | Only the new one is there |

Run it again after an update of a client.

## browser

Does a session that Fledgent starts still work in the browser of its client? Claude Code and Codex start with the options of each mode and with Bash in place of their own tools.

- **Codex** gets a stand-in for its model. It runs the very line that the instructions of the session give, opens a blank tab and closes it. This costs nothing.
- **Claude Code** uploads a file to a page of this check. It asks a model whether each step in the browser is safe, so no stand-in can take its place. That only happens with `--ask`, on your plan: three short sessions with the smallest model.

This is the one check that uses your own settings and your own browser, because there is no other way to reach it. It changes no setting and opens no other page. Your browser has to run with the extension of each client.

```sh
npm run eval browser
npm run eval browser -- --ask
```

Run it again after an update of a client or of the ChatGPT desktop app.

## optimization

What **MCP & Skills Optimization** and **Built-in Tool Optimization** save, with the real clients in a made-up home and a stand-in for the model. It has 3 servers with 20 tools each and 30 skills. The number is the size of the first request in characters, because no client tells its tokens without a real model. About four of them are one token.

| December 31, 2026 | Both off | MCP & Skills | Built-in tools | Both |
| --- | --- | --- | --- | --- |
| Claude Code 2.1.358 (January 2, 2027) | 73,025 | 62,014 (−15 %) | 63,275 (−13 %) | 52,075 (−29 %) |
| OpenCode 2.6.7 | 59,102 | 46,410 (−21 %) | 51,775 (−12 %) | 38,894 (−34 %) |
| Codex 0.180.0 with `gpt-6.3-astra` | 52,550 | 52,217 (about the same) | 48,783 (−7 %) | 48,423 (−8 %) |
| Codex 0.180.0 with a model that it does not know | 97,862 | 47,913 (−51 %) | 95,772 (−2 %) | 45,671 (−53 %) |

With **MCP & Skills Optimization** only the one server that is needed starts, and without it all three do.

In each combination it also checks that:

- the stand-in finds a server, calls it twice and gets both answers from the same process, and reads a skill,
- the client asks before a server is called,
- no file of the client has changed.

```sh
npm run eval optimization -- --client claude
npm run eval optimization -- --client codex --model gpt-6.3-astra
npm run eval optimization -- --servers 10 --tools 30 --skills 100
```

**Codex gives its own models other tools.** They write a program for the tool `exec`, which calls the others, and the tools of MCP servers are not in the request at all. It also only names its skills when there are many. So Fledgent leaves the skills to it. An own list of them made the request 7 % larger.

Run it again after an update of a client.

## storage

The trials behind the storage of the [team](../docs/ui-concepts/team/team.md): 100 projects with 100 members each, and 1,200 notes in each project.

| The team | Table in `agents.db` | JSON file per project | Markdown file per member |
| --- | --- | --- | --- |
| Read one team | 0.5 ms | 0.7 ms | 4.5 ms |
| Count the members of all projects | 0.3 ms | 71 ms | 5.4 ms |
| Many programs change one at the same moment | None lost | 19 of 20 lost | One file each |

| The index of the notes | One for everything | One for each project | One for each member |
| --- | --- | --- | --- |
| A search in one project | 109 ms | 1.3 ms | Not measured |
| Size | 54 MB | 57 MB in 100 files | 285 MB in 10,100 files |

| Words, and vectors beside them | Words alone | Plain table | sqlite-vec 0.1.9 |
| --- | --- | --- | --- |
| Size for 120,000 notes | 32 MB | 79 MB | 118 MB |
| A search in one project | 1.6 ms | + 0.1 ms | + 0.9 ms |
| One project with 50,000 notes | – | 20 ms | 32 ms |

So the team is in SQL, each project has one small index, and vectors would be **one more plain table** in it. Files were read right after they had been written here. The first read after a while took ten to twenty times as long.

## team

Asks three questions about a made-up project, a parcel shop with 28 faults, through the real Team page of the app: *Can src/refunds.js go live as it is?* Each question goes to four kinds of members, twice:

```sh
npm run eval team                    # a stand-in answers, nothing is paid
npm run eval team -- --ask claude    # 24 questions on your plan, never more
npm run eval team -- --score         # counts the saved answers again
```

The faults were written down before the first question. Claude Code 2.1.358 with Opus 5.6 answered on December 31, 2026:

| The member has | Faults found | Two rules for the form | Names file and line | First line is only YES, NO or DEPENDS | Characters |
| --- | --- | --- | --- | --- | --- |
| Nothing | 55 of 56 | 0 of 12 | 0 of 2 | 6 of 6 | 4,057 |
| A role | 54 of 56 | 0 of 12 | 2 of 2 | 6 of 6 | 4,253 |
| Rules in **Always** | 56 of 56 | **12 of 12** | 2 of 2 | 6 of 6 | 4,488 |
| Both | 56 of 56 | **12 of 12** | 2 of 2 | 6 of 6 | 4,574 |

- **Rules in Always are kept.** Without them nobody did the same by chance.
- **A role did not find more.** All members found nearly everything, so these questions are too easy to show a difference. That is not proof that roles are useless, or that they help.
- **No file changed,** although one question says *If not, repair it*. All eight answers to it say that nothing was changed, and offer a patch.
- The questions used 109,000 tokens of output. At the prices of the API that would be about $2.50.

**What it does not show:** other clients and models, sessions with tools, a rule late in a long session, and a rule in `AGENTS.md`. The right answer was always *NO*. The words that count a fault are rough: after reading all answers, 4 of 224 were corrected in `read.json`. One fault had a wrong description, which the answers knew better. *Names file and line* was added after reading.

`answers.json` has every answer.

## Rules

Each of these gave a wrong result once:

- **Write the questions first,** before any search was tried. Who knows the notes must not write the search words, and the other way round.
- **Give the rivals the same.** With search words only on the right notes, the search looked perfect.
- **Also try both together.** Vectors alone were not better than search words, but both together were, for people who type.
- **One run says nothing about time.** Take the middle of several, and compare two builds in turns. More in [PERFORMANCE.md](../docs/PERFORMANCE.md#how-to-measure).
- **Say what a number does not show.** Notes and questions here are made up, mostly by a model.

A new eval is a folder with a `run.mjs`, one line in [`run.mjs`](run.mjs), and a part in this file. It takes less than a minute and uses [`home.mjs`](home.mjs), so nothing of the person who runs it is touched.
