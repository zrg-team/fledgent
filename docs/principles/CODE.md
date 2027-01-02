# Structured code

Several people and agents work on Fledgent at the same time. Each of them has to find a part quickly, change it alone, and know that the rest still works. All folders are listed in [CONTRIBUTING.md](../../CONTRIBUTING.md#project-layout). See also [all principles](README.md).

## Every part has its folder

TypeScript is in `apps` and `packages`. Programs in any other language are in `engines`, one folder each.

**Why:** People should be able to find and extend a part without knowing all of the code.

- Each screen has a folder in `apps/ui/src/features`, and a file for its texts in each language. What two screens share moves to `components` or `lib`.
- The only exception is the window in `apps/desktop/src-tauri`, which belongs to the desktop app.

## Each job is done in one place

**Why:** Two copies of a rule drift apart, and then the app says one thing and does another.

- Usage, limits and prices are worked out in `engines/meter`. Every call to a model goes through `receipt()` in `engines/app/src/history/mod.rs`, or its cost is missing from the report.
- What is special about a client is in files of its own: one in `packages/contracts/clients`, and one in `src/clients` of each Rust program. All other code takes the clients from the list there and asks what they can do, but names none of them, and `tests/clients.test.mjs` finds it when it does. A new client is then [a few new files](../../CONTRIBUTING.md#clients), and not a search through the whole code.
- The same goes for source control. Each system has its own file in `engines/app/src/control`, and no feature is built for Git alone.
- What a page explains comes from the list that the program uses. The file of a client in `packages/contracts/clients` says which tools a session loses, and the **Freehand** page shows that same list.
- The only exception is a bundled skill. It is copied into a project alone, so each one has its own copy of a shared script, and a test compares the copies.

## Rust does the work, the page shows it

Reading, writing, downloading, checking, counting and waiting are the work of Rust programs. The page asks and shows the answer.

**Why:** It is faster, needs less memory, and keeps the page free.

- The page never works out a price, a limit or a grade.
- One library, `engines/files`, reads, joins and writes the files of a project. All programs use it, so they agree on what has changed.
- Nothing of the app runs in Node any more, and it [stays that way](../PERFORMANCE.md#from-node-to-rust). Node only builds the page and runs the tests.

## The best package comes first

For learning, memory and optimization, look for the best open package, whoever made it. Our own code covers only what no package does.

**Why:** Features like these are hard to get right, and a famous name does not say that a package fits.

- Try the candidates on the same made-up data. The numbers decide.
- Check the license, the last release, known attacks, and whether it runs without a key. When few people use it, read all of its code first.
- It is copied in with its license and a fixed commit, as in `engines/learning`. When only its way of working is taken over, as in `engines/memory`, a `NOTICE.md` there names the source and has its license.

## Nothing is trusted before it is checked

**Why:** Comparing every answer has found mistakes that no test had found. And any update can change what a client does.

- A part is replaced when the old and the new one give the same answers to the same input, and all of the new one has unit tests. An intended difference is written down.
- A file that people can edit is checked each time it has changed. What can not be used changes nothing, and its last good text stays in use. No file ever gives a permission: the switches for commands and servers stay in the database.
- What we know about a client is checked with the real program, and again after its updates. The checked version is written beside it. The documentation does not say everything.
- Tests use made-up sessions, copies and an empty home folder, with a stand-in for the client. They never touch anything real, and never use a plan.

## What is running keeps running

Agents run for days, and the app that people have open runs from the folder that is being changed.

**Why:** Neither an update nor a change may cost anybody a session or a saved key.

- The app understands programs and data from before an update. Some old names stay in the code for this reason, so do not clean them up without checking.
- A save names the version that it was made from, so that nothing newer is overwritten. A file has no version, so what was replaced is kept and read once more.
- Unfinished work stays in a copy. `dist` is built once at the end, when all checks have passed.
- A change below `apps/desktop/src-tauri` ends every terminal in the development window. Ask the people who work there first.

## Documents say what is true

A document is a Markdown file in `docs`, in English, and uses the names that are on the screen. There is no second version in another language.

**Why:** One wrong promise makes people doubt all the others.

- A gain is named when it was measured, a function when it exists, and a risk where people meet it. Only the [vision](../VISION.md) and the [plan](../plans/CLIENT-SYNC.md) in `docs/plans` describe goals, and the plan says what is built already.
- When something changes, its document changes in the same step.
- Only what has to be clicked is HTML: the architecture page and the mocks in `docs/ui-concepts`.
