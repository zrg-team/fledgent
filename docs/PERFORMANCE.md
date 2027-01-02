# Performance

## Summary

With the Memory page open and nobody touching it, Fledgent needs about a tenth of one processor core and 257 MB. Minimised, it needs no processor time and 107 MB. The app is open all day beside working agents, so this resting cost matters more than any single slow click.

| Part of the open app | Processor time, ms/s | Memory, MB |
| --- | --- | --- |
| Page | 35.3 | 97.0 |
| Graphics | 27.6 | 65.5 |
| Memory program | 19.9 | 13.6 |
| Background program, then still in Node | 10.0 | 35.7 |
| Two waiting programs | 4.6 | 1.3 |
| Window and browser process | 2.3 | 30.4 |
| Helpers of the browser | 0.0 | 13.8 |
| **Together** | **99.7** | **257.3** |

Measured on December 29, 2026, with the Memory page open for 20 seconds, nobody touching it, and real data. The background program has been a Rust program since that evening, see [From Node to Rust](#from-node-to-rust). The table has to be measured again with it.

**Two causes explain most of what is left:**

- **Work is repeated although nothing has changed.** The memory program builds everything again every 15 seconds while its page is open, the cost report adds up all logs again, and the project list reads the same files once per project.
- **Small figures move all the time.** Each picture of the mascot or of a project icon makes the browser draw the window once more. Since December 30, 2026 they have 8 pictures a second and [rest when nobody looks](#a-page-that-nobody-sees).

The amount of code at the start is not one of them. About 40 % of it belongs to pages that are not open yet, but loading those later [brought nothing](#what-was-tried-without-gain).

**The order that pays off most:** start the background program before the window, ship Freehand already translated, look at each file once per project list, and let the memory program skip unchanged looks. All four are small. The first is done, and the next two have been tried in a copy.

**The rule behind all of it:** measure first, do less work second, and write it in Rust third. A faster language only makes unnecessary work cheaper.

## How to measure

`npm run eval` has ready measurements for the memory and for pages at rest, see [evals](../evals/README.md). Measure the old and the new build in turns, on the same made-up home, and compare medians. A single run says nothing here: other agents often build on the same computer, and a start can take 0.27 s or 0.57 s only because of the order.

| Question | Number to use | How to get it |
| --- | --- | --- |
| Is a still page cheap? | Processor time per second of the page and of the graphics process | `Performance.getMetrics` (`TaskDuration`) for the page, processor time of the graphics process over 3 to 6 s |
| Does something move without need? | Layouts and style updates per second | `LayoutCount` and `RecalcStyleCount`, twice, a few seconds apart |
| Is a request cheap? | Time of the first and of the later answers, processor time per request, size of the answer | Start `fledgent-app --session` and send the request 100 times |
| How much memory? | The memory only this program uses (`WorkingSetPrivate`), after real work and not after the start | `Win32_PerfRawData_PerfProc_Process` |
| Where does the time go? | Times of the parts of the slow step | `Instant` around each part and `eprintln!`, removed again afterwards, or a trace of the page |
| Does the start feel fast? | Time until the projects are visible | Cold page and cold program, at least five times |

Nine mistakes that gave wrong results before:

- **Measuring one easy request.** `--optimize-for-size` looked like half the memory with the project list alone. With mixed work it saved a quarter, and each list then cost more than twice the processor time.
- **Always the same order.** The first program of a pair pays for the cold disk and the virus scanner. Swap the order in each round.
- **Fresh `.exe` files.** Windows Defender scans a new program once, which adds up to 1.7 s to its first start.
- **Waiting in the measuring script.** `spawnSync` blocks the script itself and shows up as a delay of the app.
- **One build after the other.** Other agents build on the same computer, so the second one can look twice as slow. Open both at once and let them take turns, step by step.
- **Too few rounds.** After two rounds, the Running page seemed to cost half as much again as before its new look. After four it was the same, 113 instead of 112 ms/s.
- **A sample that is too quiet.** Six sessions with one clock for all of them ran without a late picture, while the real page stuttered. Use thirty and sixty, and give each its own clock.
- **Times on a busy computer.** The same drag took 6 and 17 ms, depending on what else ran. Count the pictures that sort layers or paint. That number stays the same.
- **Reading reserved memory.** Bun showed 220 MB reserved but used 36 MB. Report the used memory, and mention the reserved one only when it is large.

Use a made-up home with many sessions (12 projects, 720 sessions, a few long ones). Never measure with paid client calls: `FLEDGENT_PLAN` and a stand-in client replace them.

## Budgets

A change that breaks one of these limits needs a reason or a fix. "ms/s" is processor time per second: 100 ms/s is a tenth of one processor core.

| What | Limit | Measured on 29 December 2026 |
| --- | --- | --- |
| Open window at rest, page and graphics together | 60 ms/s | 63 ms/s in the open app |
| Sessions page with one working agent | 80 ms/s | 56 to 70 ms/s |
| Next picture after a click or a key | 50 ms | 8 to 50 ms, was up to 168. **Details** on the Overview and a skill on Grown take 60 to 80 (December 30, a very full project) |
| Pictures while a map is moved | 95 of 100 within 8.5 ms at 120 Hz | Reached on Overview, and on Running with up to 30 busy sessions for all but zooming and scrolling (94), see [Maps](#maps) (December 30) |
| Window that is minimised or hidden | 0 requests, 0 pictures | 0.0 ms/s and 107 MB over 20 s |
| Window with others over all of it | 0 pictures, one look at the sessions per minute | 0.0 ms/s for the page and graphics, was 165 (December 30, start page) |
| Page that was open before, until its content | 150 ms | 31 to 132 ms (January 2, 2027), see [Kept answers](#kept-answers) |
| Window after a click on the icon, in the colors of the page | 100 ms, nothing white | 40 to 60 ms (January 1, 2027), see [Start](#start) |
| Cold page until the projects are visible | 500 ms | 637 ms with 12 projects and 720 sessions |
| Background program until its first project list | 350 ms | 355 ms |
| A repeated request when nothing has changed | 5 ms | Project list 8 to 14 ms, the other lists 0.4 to 2 ms |
| Background program in use | 40 MB | 36 MB |
| Rust program that stays open | 15 MB, under 5 ms/s | Memory program 13.6 MB, but 20 ms/s |
| Program that only waits | 1 MB, 1 ms/s | 0.7 MB, 5 ms/s when it also watches documents |
| Freehand, start of each client session | 200 ms | 126 to 147 ms (December 30) |
| Freehand, one short command in Bash | 50 ms | 40 to 44 ms on Windows (December 30) |

The limits are proposals based on what was reached or tried, not on user studies.

## Window and page

A page costs most through what moves on it, not through React. The browser draws the whole window for every picture of an endless animation, up to 120 times a second.

### Animations

The number of pictures per second decides the cost, and the kind of element decides the rest. One 40-pixel figure that moves all day, on a page with 60 cards:

| How it moves | Graphics, ms/s | Layouts in 5 s | Use it |
| --- | --- | --- | --- |
| Part of an SVG, endless CSS animation | about 265 | 5 | No |
| HTML element, endless CSS animation | about 255 | 1 | No |
| Part of an SVG, moved every 80 ms (the slow clock) | about 50 | about 95 | For drawings that exist |
| HTML element, CSS `steps(8)` | about 55 | 1 | Best for new figures |
| Canvas, drawn every 80 ms | about 50 | 1 | For many figures at once |

- **Endless CSS animations** go to the slow clock in `lib/calm.ts` by themselves. Pass endless ones made in code to `calm()`.
- **Count pictures, not layouts.** On the Overview the figures took about 40 ms/s, and the layouts were 1 ms/s of it. So half the pictures save half, and another kind of element saves almost nothing.
- **Figures that are always visible** belong in `figures` in `main.tsx` (`.avatar, .bit, .beat, .dot, .slWho`), so they get 8 pictures a second. Under the pointer they move smoothly.
- **Figures out of view stand still,** also in a long list. `lib/calm.ts` asks the browser which ones can be seen. One that comes into view is at once where it would be by now. With 100 projects, the page of all projects takes 3.9 instead of 59.4 % of one processor core, and with 12 it is the same as before (December 31, 2026, made-up projects, the work of the page alone).
- **What lies above moving figures needs a layer of its own.** For each step, Chrome sorts all parts of the page again, and compares each part that is drawn later with each figure that moves. The main menu is drawn after the page and has a small icon for each project. With 100 projects that took 480 ms/s in the evening, and now it is 51: `will-change: opacity` in `shell.css` makes the menu one part. On such a layer, letters are only sharp when it has a color of its own below them.
- **Measure at the same time of day.** What the figures do depends on the clock and the date (`app/bitScene.ts`). At night the page of 100 projects took 36 ms/s, in the evening 480. `npm run eval pages` sets the clock to an evening.
- **What cannot be seen still moves.** `opacity: 0` does not stop an animation. The invisible wheel in the search took 490 ms/s above 100 projects. Give it `animation: none` until it is needed.
- **Where many things move at once,** name the place in `crowd` in `main.tsx`, or pass `'crowd'` to `calm()`. While somebody uses the page, the graphics card moves them, with each picture of the screen and beside the work of the page. With 12 pictures a second a light jumps along its line, and all of them stand still whenever React draws. After 5 minutes without a touch, or one minute in another window, they go to the slow clock and get those 12.
- **A crowd must be cheap to move freely.** Only `transform` and `opacity`, one moving part for each sign, and `overflow: clip` around it, or the browser makes a layer of all that comes behind it. The ring of a session had ten moving parts and has one.
- **What moves out of view is left to the page.** One such sign makes it draw a hundred pictures a second. Give the element around it `ref={sign}` from `lib/sign.ts`, and it rests until it is in view.
- **What it costs:** with 30 busy sessions, page and graphics together take 904 instead of 1,073 ms/s. With 4 it is the same as before (615 and 588, within what two runs differ). Both on December 30, 2026, sample data.
- **New figures** can be HTML layers or one small strip of pictures with `steps()`. They need no script.
- **Animate only `transform` and `opacity`.** `width` is still animated in `shell.css`, `storage.css`, `running.css` and `notices.css`. That is fine for one short movement and wrong for anything that repeats.
- **`backdrop-filter`, `drop-shadow` and large blurred shadows** are drawn again whenever something behind or below them moves. No style uses `backdrop-filter` any more, and only `agentIcons.css` and `covers.css` use `drop-shadow`. Keep them off moving things.
- **Things that move side by side** belong on one strip of pictures. Three moving bars cost three layers, and one strip with `steps()` costs one.
- **A figure with a fixed size and place** (`position: absolute`) costs a tenth of the layout work, because nothing around it can move.

### A page that nobody sees

The browser stops a minimised window by itself. It does not know when other windows lie over the whole of ours, so `sight.rs` in the desktop window looks once a second while another window has the keyboard. Then it tells the page, and `lib/sight.ts` keeps the answer.

- **Ask `unseen()`, not `document.hidden`,** before the page asks for something or draws. Both changes arrive as the event `visibilitychange`.
- **The page stays drawn.** It stands still but is not hidden, so nothing flashes when the other window is moved away. It goes on after half a second at most, and at once when it gets the keyboard or the pointer.
- **Learning goes on.** What reads new sessions by itself uses `document.hidden` on purpose, and `useLive` still looks once a minute. A project also learns while somebody works in another window.
- **The figures rest earlier.** When somebody has worked in another window for a minute, the mascot and the icons stop where they are, also when a part of the page can be seen.
- **Only on Windows so far.** The browser of macOS is said to notice covered windows by itself, which nobody has tried with Fledgent. On Linux nothing tells the page.

### Start

The page loads 1,168 KB of code before the first picture. It was 1,245 KB before the Apps page became a part of its own on December 30. With made-up data and in a browser without a window, that picture is there after 170 ms and the projects after 230 ms. All scripts together run for 101 ms of it.

- **Largest parts:** `react-dom` 181 KB, the packages 147 KB, terminals 85 KB, icons 79 KB, apps 77 KB, `zod` 60 KB.
- **Less code does not make the start faster.** The browser only looks over what is not called, so 437 KB less [brought nothing](#what-was-tried-without-gain). What runs at the start is what counts.
- **Parts of their own** pay off when they are very large, such as the terminal, or hold many pictures, such as the page of the apps.
- **The font** sits inside `app.css` as text, 83 KB of 308 KB.
- **Never import** `TerminalScreen.tsx`, `OutputScreen.tsx` or `lib/xterm.ts` directly. That brings 507 KB of terminal code back into the start.

**The window is there long before the page.** On Windows, it is on the screen about 50 ms after the click on the icon, and the browser has its first picture after about 850. Until January 1, 2027 it was white for all of that time, and once more for a moment when it came back from being minimised. Most of the wait is the start of the browser and of the driver for the graphics card. Nothing in the app [made it shorter](#what-was-tried-without-gain), and the page is there as late as before (867 and 881 ms, median of 7 starts in turns). So the window has to look right without them:

- **It paints the frame of the app by itself:** the side panel and the page beside it, in the colors of the theme. This is `opening.rs` in the desktop window. The page tells it the colors with every change, and `~/.fledgent/window.json` keeps them for the next start. `tests/opening.test.mjs` compares the measures with `shell.css`.
- **The browser waits below the lower edge of the window.** Its first pictures are empty. Hidden, it would stop drawing and lose the keyboard. `useOpening.ts` says when the page is drawn. Then the browser takes its place, and the page comes out of the same frame within 0.14 s.
- **Paint such a frame in one step.** Each single step can be seen: when it was painted directly into the window, the page in it was gone for about 20 ms in 4 of 7 starts.
- **Never fade in the page itself.** Chrome holds back its first picture while everything has `opacity: 0`, and it came after 1,240 to 1,490 ms. A curtain with the look of the frame lies above the page instead, and goes away.
- **When no page comes,** the title bar of Windows is back after 10 seconds, so that the window can be moved and closed.
- **On macOS and Linux,** the window only has the color of the frame from the start.

### Kept answers

Some questions take long with real projects: 0.5 s for the costs, 0.6 s for the finished sessions, 1.1 s for the sizes on the disk, and up to 3.3 s for the work of the last sessions. So a page shows the last answer at once and asks all the same. The new answer then takes its place. This is `useKept` in `lib/kept`. In the installed app, the answers are also there at the next start, in the IndexedDB of the page.

Time from a click until the content is on the screen, median of 5 starts for each build in turns:

| Page | Before | Now |
| --- | --- | --- |
| Storage | 956 ms | 132 ms |
| Sessions of a project | 677 ms | 61 ms |
| Cost of a project | 539 ms | 31 ms |
| Memory of all projects | 246 ms | 94 ms |
| Results | 231 ms | 36 ms |
| Overview, Memory of a project | 87 and 56 ms | 87 and 68 ms, the same within what two runs differ |

Measured on January 2, 2027 in a browser without a window, with 4 made-up projects and 240 sessions. Made-up data answers too fast, so each answer was held back for as long as it took with real projects. The very first time, every page waits as before. At rest nothing changed: the Overview takes 46 instead of 47 ms/s and Running 26 instead of 24, the work of the page alone, median of 7 runs each.

- **Use it for what takes longer than about 100 ms.** Below that, the question itself is quick enough. Tasks, settings and the list of files take 30 to 60 ms and are not kept.
- **Never keep what runs right now,** or whether something is allowed. A page would show work that ended long ago. Live sessions, terminals and containers always wait for their answer.
- **`old` says that the answer is from the last time.** Use it where a wrong one would do harm: **Clean up** on Storage waits for the new sizes, and a finished session is listed only when it is known that nobody works in it.
- **What somebody deletes has to go from there, too.** `forgetAfter` in `kept.ts` names the actions. A new kind of answer with the words of a session or a memory belongs in its lists, and in [Data and privacy](PRIVACY.md#kept-for-the-next-start).
- **Answers of another version are not used.** `scripts/ui.mjs` makes a sum of everything in `packages/contracts`, and each answer is stored with it.
- **Only what is new moves.** `components/Soft.tsx` fades in what says something else, and lets the rest glide to its place, in 220 ms. An answer that says the same draws nothing. With more than 80 changes, with reduced motion and in a covered window nothing moves.

`tests/kept.browser.mjs` checks all of this with the real app in a made-up home.

### Lists and React

- **Long lists** draw only what is visible, with `useRows` from `lib/rows.ts`. Do not add `content-visibility` or the scroll anchoring of the browser there: both work against it.
- **Drawing again in React** costs little on a small page and a lot on Running, see [Answers that say nothing new](#answers-that-say-nothing-new). Do not add `memo` or `useMemo` without a profile that shows the need.
- **What moves with the pointer** is set directly on the element, never through a CSS variable on a parent. A variable is inherited by everything inside and made each step of a drag several times slower.
- **Diagrams** rest completely when nothing moves. `components/canvas` and `components/graph` ask for the next picture only while something is on its way.
- **The Overview** shows something of almost every page, so it asks rarely. Memories are read when a session stops working and else every 5 minutes, results when work starts or ends, figures of cost and disk after an action. Its small pictures of results are pages without scripts. At rest it takes 27 ms/s, and the simpler page before it took 22 (December 30, 2026, sample data, both measured at the same time). While a skill is tested, it is drawn once a second. These two numbers are the work of the page alone. With graphics and browser process, while one agent works and the sample acts out a skill test, it takes 155 ms/s, and the page before took 92. It was 210 until the light on the line got fewer pictures.
- **Many colors on a canvas** cost nothing if everything of one color is drawn at once. The map of 600 memories and 1,727 lines takes 2.9 ms for each picture with a color for each group. With three colors, drawn dot by dot, it took 3.3 ms.

### Maps

A map is one large sheet. What moves it, what is outside of the view and what lights up decide if it feels smooth. All of this is in `components/canvas`, so every map has it.

- **Lift the sheet only while it moves.** `data-moving` gives it `will-change: transform` from the first touch until 140 ms after the last one. The graphics card then only shifts a finished picture. Always on, the letters would be blurred after a zoom.
- **Put away what cannot be seen.** The browser draws about 4,000 pixels around a lifted sheet, and each small thing that moves out there is a layer of its own. That made a step of Running five to nine times dearer. `away.ts` gives those nodes `opacity: 0`, so the browser skips them. The Tab key still reaches them.
- **Point without React.** `pointing.ts` waits 45 ms before a node counts as pointed at, and then sets `data-lit` and `data-dim` on the elements. Cards that are only crossed on the way to another one do not light up.
- **Few pieces per drawing.** `opacity` on a line of an SVG, `transform` on many small bars and `translate: 0px 0px` each make a group of its own. Use `stroke-opacity`, one path for all bars, and no `translate` at all for a node that is in its place.
- **Move only the wires of the node in hand.** Its way is known, so nothing has to be measured until it is dropped. The same goes for nodes that glide: `getComputedTiming().progress` tells how far they are. Measuring all ends for each picture asked for 24,000 places in five seconds.
- **Loosen what moves.** Chrome sorts all layers of the page again for each step of something that a script moves, because it could be above or below something else now. With 30 sessions that took 4.3 of the 8.3 ms there are. It leaves that out for what has an animation of its place. So `loosen()` in `motion.ts` gives the map, its dots and a card in the hand an animation that rests and adds nothing. Sorting then takes 0.0 ms.
- **Change nothing else while the map moves.** The map is one picture, and each new word on it is laid out and painted between two steps. News waits in `useStill`, clocks in `lib/useSecond.ts`, and signs in `whenCalm`, for two seconds at most. `hush()` stops what moves freely. The number of the zoom follows eight times a second, and the dots are drawn larger and not painted again.
- **Only somebody who moves the pointer points.** Each node that steps back is a picture of its own. While somebody scrolled, another node came to the pointer again and again, and the whole map went dark and bright. `pointing.ts` now waits until the pointer itself moves.
- **Draw only the rows in view.** `useAwake` leaves the others as they were. One that comes into view is there at once, and gets its news when the map stands still.
- **Steep wires share a line.** Thirty curves from one node lay so close together that they became one thick beam. `route.ts` gives each node one straight line, and each wire leaves it where its session is.

Running with many busy sessions, share of pictures that came late (more than 12.5 ms at 120 Hz), before and after these rules, on December 30, 2026:

| Step | 30 sessions | 60 sessions |
| --- | --- | --- |
| At rest | 5.1 → 2.0 % | 15.9 → 1.1 % |
| Zoom | 11.9 → 6.5 % | 32.8 → 5.9 % |
| Scroll | 14.8 → 5.6 % | 44.7 → 3.9 % |
| Drag the map | 8.3 → 3.4 % | 16.5 → 16.7 %, and 3.8 % when nothing was scrolled right before |
| Drag a card | 8.3 → 1.9 % | 14.7 → 16.0 % |

What is left with 60 sessions is a drag that begins while rows still glide to their places.

**Grouped Running map, December 31, 2026.** A checkout with more than ten active sessions starts with six cards and keeps every waiting or selected session visible. The totals still cover the entire checkout. Workflows with more than four tasks start with three, with files and MCP servers always available.

In a separate 60 Hz headless Chromium check at 1440 × 900, the sample had 60 busy sessions across two checkouts and one Fledgent run. Four alternating runs of 125 wheel steps gave a median of 395 ms of browser main-thread work before grouping and 243 ms with the groups folded. The 95th percentile frame interval stayed at 16.7–16.8 ms. Expanding both checkouts restored all 61 cards and took 395–398 ms of main-thread work for the same scroll in two runs. Three more runs on the final build measured medians of 456 ms before grouping and 316 ms with the groups folded, a 31% reduction. These numbers measure scrolling, excluding page load.

**Source control in Running, January 2, 2027.** The page asks every 4 seconds while it is open. The app decides which folders it looks at again, in `service/source.rs`:

- One look starts Git once, for `status`. Lines are counted and commits are read only when its answer, the time of a changed file or a branch is new.
- A folder is looked at every 4 seconds after a change, every 15 seconds once nothing has changed for 20 looks, and a worktree without a session once a minute. Looking never takes more than a twentieth of the time, however large the repository is. Of more than 12 folders, only those with the latest work are looked at.
- Nothing is written. `--no-optional-locks` keeps Git from touching its index, so it does not get in the way of an agent that commits.
- Which session has written a file comes from the logs that the program for the changed files keeps open anyway. It holds a number of 8 bytes for each name in a command instead of the name.

Measured on Windows in a clone of this repository with 6 worktrees, while other agents compiled: 1.2 s for the first look at all 7 folders, a median of 0.4 s for a look without news, and 4 s until a new change was seen. Asking 8 real sessions about 119 changed files took 0.8 s the first time and 16 ms after that. The processor time was not measured.

**Search in Running.** The map builds its searchable fields only with a nonempty query. A 65 ms delay groups keystrokes, and updates to clocks and resource meters alone do not trigger another search. Each child refers to its ancestors by index, so a command can match its app and branch without repeating those names in every task.

Conversation search waits 180 ms after typing. Field-only queries skip it. The UI allows one native conversation request at a time, discards stale answers and keeps up to 20 excerpts per source for the current query. It reuses answers while the log and session state stay the same. A change in the turn count, output tokens or sub-agent steps refreshes the affected conversation, including a search that previously returned zero matches. The map can show results while more logs are being searched. A single popover sits outside the zoomed layer.

On December 31, 2026, synthetic maps of 1,000 and 5,000 nodes took 9–14 ms and 60–79 ms respectively for a round trip to the release build of `fledgent-find` on Windows. These are the ranges of medians for five queries with one warmup and three timed runs each. The timings include JSON transfer over pipes and exclude the typing delay, app validation and rendering.

### Style rules

**One wrong rule with `:has()` makes every page slower.** The browser keeps one list for all `:has()` rules together. It says what to look at again when an element comes or goes. A rule such as `.tick:has(:disabled) > *` puts "everything" on that list. From then on each new row on any page made the browser work out the styles of all 3,000 elements, 12 to 18 ms each time. Now it takes less than 1 ms.

- **What follows a `:has()` needs a class or an attribute:** `.a:has(.b) > .c`, never `> *`, `> button` or `> :not(.b)`. A test in `tests/interface.test.mjs` refuses the others.
- **`:has()` on the element itself is fine:** `.a:has(> svg)::before`.
- **Never `:has(i)` inside of `:not()`.** Set an attribute in the component instead.

The same happens on a smaller scale with an attribute that changes for the whole map, and with variables:

- **A rule below `[data-narrow]` ends with a class.** With `> span` or `> svg` the browser looked at all 1,560 elements of the map when details made it narrower, 19 ms. With classes it is 190 elements and 2 ms. What can simply go on a narrow map gets the class `onlyWide`.
- **A variable that changes is not inherited.** `--fold` on the sheet made every element of the map be looked at again. `@property` with `inherits: false` in `canvas.css` stops that, and the few places that need the value ask for it with `inherit`.
- **Do not measure right after a change.** To ask for `scrollHeight` or `offsetWidth` lays out the whole page at once. For a field that grows with its text the browser has `field-sizing: content`.

### Answers that say nothing new

The page asks every 1.5 to 8 seconds, and most answers are the same as before. As new objects they still made React draw the whole page, about 80 ms each time on a full Running page.

- **`share()`** in `lib/share.ts` keeps every part of the old answer that says the same. Use it wherever an answer is kept.
- **`useSteady()`** does this for an object with functions, such as `ctx`. A function stays the same one and always does what the newest would do. So `memo` works on the pages and nodes that get it.
- **`startTransition`** is for news that nobody waits for. What somebody clicks or types goes first.
- **A figure that depends on the day** needs `ctx.today`, because the page is no longer drawn again by itself.

### Changing pages

- **The tab answers first.** `go()` changes the page in a transition and tells the menu and the tabs at once where it goes (`aim` in `useController.ts`). The old page stays and moves until the new one is there. On a computer that is four times slower, a click on Running shows after 0.1 instead of 3 seconds.
- **Point, then read.** A page with a file of its own names itself in `part()`, and `warm()` reads that file as soon as somebody points at its tab.
- **Cut long work up.** The first picture of 400 memories took 320 ms in one piece. `breath()` in `lib/breath.ts` lets the page answer every 5 ms.
- **Look up all animations at once.** `getAnimations()` goes through everything that moves on the page, also for one element. `lib/calm.ts` asks once per picture, not once per animation.

### Asking for news

- **Use `useEvery` or `useLive`** for anything that repeats. They rest while [nobody sees the page](#a-page-that-nobody-sees) and never ask twice at once.
- **Ask for changes, not for everything.** `terminalList` and `terminalElsewhere` answer with what is new since the last time, in 0.4 to 2 ms.
- **Follow events where one exists.** A session that ends is a reason to read. The clock is only the fallback.

## Background program

The background program should only pass questions on and answer from what it already knows. The project list is its largest regular cost, because the page asks for it every 8 seconds.

### What each request costs

Measured with a made-up home of 12 projects and 720 sessions, when this program still ran in Node. "First" is the first time after a start, "later" is every time after that.

| Request | First, ms | Later, ms | Asked every | Remark |
| --- | --- | --- | --- | --- |
| `list` | 270–570 | 17–26 | 8 s | 262 KB for 12 projects |
| `progress` | 1 | 0.3 | 0.3 s busy, 2.5 s idle | Fine |
| `terminalList` | 1 | 0.4 | 1.2 to 15 s | Sends only changes |
| `terminalElsewhere` | 104–589 | 1–2 | 2.5 s | Sends only changes |
| `live` | 10 | 2–3 | 1.5 s watched, 10 s otherwise | Fine |
| `memoryHome` | 57–594 | 3.5–8 | 15 s | The Rust program does more than needed |
| `memoryTidy` | 230 | 3–16 | 15 s on the Memory page | 3 KB with 509 memories, and 23 letters when nothing is new. The first one starts the Rust program |
| `storageTotals` | 243–994 | 7–24 | On opening | 73 KB |
| `costScan` | 258–837 | 290–376 | On opening and on events | Repeats all the work |
| `previewList` | 30–60 | 30–60 | 1 to 9 s | Repeats all the work |
| `syncLook` | 225 | 69 | Only when somebody looks | December 30, 2026, a made-up project with 300 instructions and 24 skills. Most of it is the start of `fledgent-skills` |

**Plan limits are the slowest question, and nothing waits for it.** Claude Code took 4 to 6 seconds for its usage command, 3.9 of them processor time (December 29, 2026, with 68 sessions in the last week). So the clients are asked only while somebody sees the **Cost** page: at once when it opens, and then every 30 minutes, which is 2.2 ms/s. Who opens the page again and again cannot start them each time. A client that told something or was asked in the last 5 minutes is left alone, also when it did not answer, and the page has its figures after 0.2 seconds. How long it is left alone is `PAUSE` in `engines/meter/src/plans.rs`, and how soon an open page asks again is `pace` in `features/costs/useLimits.ts`.

### The search

A search has to answer before the next letter. Measured on December 29, 2026, with four real projects of 160, 1,487, 57,500 and 61,900 files:

| Question | Time |
| --- | --- |
| Names of files in one project of 1,487 files | 0.3 ms |
| Names of files in all four projects | 6 to 17 ms |
| 300 names of the page | 1.1 ms |
| Text of all files in a project of 1,487 files | 28 to 38 ms |
| Text of all files in a project of 61,900 files | 174 to 193 ms, and 1.2 s when Windows has read none of them yet |
| First answer, with the start of the program | 24 ms |
| First list of a project of 61,900 files | 361 ms |

The program needs 43 MB with all four lists, which is over the budget. It ends 30 seconds after the last search.

**The package was chosen by a trial:** 44 searches with a known right file, such as short forms, typos and words in another order, in lists of 1,475 and 61,761 paths.

| Way to compare | Right file first | In the first five | Time for 61,761 files |
| --- | --- | --- | --- |
| Before: all letters of a word side by side | 26 | 30 | 5.2 ms |
| nucleo-matcher | 34 | 38 | 2.2 ms |
| kartta-fuzz | 37 | 40 | 1.0 ms |
| frizbee, whole path, with typos | 35 | 40 | 2.5 ms |
| **frizbee, name before folder** | **40** | **43** | **2.0 ms** |

These searches were also used to tune the order. With 30 new ones, the right file was first in 26 and among the first five in 28. A project can have the same name in several folders, so not every other file at the top is a mistake.

### The project list

With real data of 4 projects, the list takes 12 to 16 ms and is 216 KB large. That is only a third faster than with Node, because most of the time is not lost in the language:

- **Reading and checking the saved projects** takes about a quarter, although hardly ever one of them has changed.
- **Which MCP servers each project has** takes another quarter. `servers()` in `engines/app/src/clients/routes.rs` looks at the settings files of all clients. One look is shared by all projects of an answer.
- **The rest** are database questions, and turning everything into text and hashing it, only to find out that nothing is new.

Since December 30, 2026 a saved project is read again only when its text has changed, and questions at the same time share one answer. With 12 made-up projects this helps only in the second case: four questions at once take 4.3 instead of 7.6 ms of processor time each. A single one still takes 7 to 8 ms, and the memory is the same. So reading the projects was not what costs. The next step is the size. Of the 50 KB per project, 26 KB are the built-in Freehand tools, which are the same for all projects. Only projects that changed need to be sent, the way `Changes` does it for terminals.

**A shared look belongs to one answer only.** The first trial kept it until the end of the current step. A test then saw an old server list right after a change was saved. Pass the shared look as an argument, and never keep it in the module.

### Start

The first answer comes about 2.8 times sooner than with Node, see [From Node to Rust](#from-node-to-rust). What helps:

- **Start it before the window exists.** Changing the order in `main.rs` brought the window with its projects from 0.93 to 0.60 s.
- **Look around early.** `Service::warm` prepares the first list while the window is still being made.

### Memory

After 180 questions with a copy of real data, the program holds 8.7 MB of its own. With Node it was 62.3 MB, already with `--max-semi-space-size=1`.

- **Never keep whole logs or long lines.** Read a part, answer, let go.
- **What was read once is not read again.** To count [how memories are used](../CONTRIBUTING.md#memory), 18 GB of logs take 17 s the first time (January 2, 2027), in the background and on at most half of the processor cores. Questions are answered after at most 181 ms meanwhile. The next start takes 0.5 s, because only new lines are read.
- **Each request runs in a thread of its own.** A thread that waits costs almost nothing, so none of them needs a trick to stay free.

### Rules

- **No list request waits for a program.** It answers with what is known and marks the rest as loading.
- **No large program only waits.** `fledgent-wait` does that with 0.6 MB.
- **Changes begin in the order in which they were sent.** Questions run side by side, but two changes of the same project must not overtake each other (`Turns` in `command/session.rs`).
- **Programs for repeated questions stay open** with `Steady` and end by themselves after 30 to 60 seconds without one.

## Rust programs

Work that reads many files, compares, counts or waits belongs in a program under `engines/`. A Rust program is not fast by itself, though. It has to skip what has not changed, or it repeats the same work faster.

| Program | What it does | State |
| --- | --- | --- |
| `fledgent-app` | Answers the window, the browser and the command line, and learns in the background | 8.7 MB after 180 questions, short commands after 19 ms |
| `fledgent-scan` | Finds projects, tools and clients | 80 ms for a machine check, was 425 ms |
| `fledgent-live` | What runs now, conversations, search | 22–25 ms processor time per look at all sessions on a busy computer, was 78–203. Reads only new lines, and [answers for all folders at once](#one-question-for-all-folders). A look at 12 containers takes 4.5 ms over a pipe, was 15: four lines to Docker carry all questions, not one line for each |
| `fledgent-term` | Holds the terminals | 0 ms/s for ten sessions while nobody looks, was 27 |
| `fledgent-wait` | Waits in place of the larger program | 0.6 MB each. Looks at the documents every 15 s, was 3 s |
| `fledgent-tray` | The icon beside the clock, also without a window | 1.9 MB of its own on Windows, 5 MB on Linux, 20 to 43 MB on a Mac, and no processor time in 20 s while nothing runs |
| `fledgent-disk` | Storage totals | 7–24 ms after the first count |
| `fledgent-meter` | Costs | 290–376 ms every time, should be close to 0 |
| `fledgent-memory` | Memory page | 12 ms per look when nothing has changed, was 105. [First answer after 0.3 s with 16,000 memories](#many-thousands-of-memories), was 2.2. Ends 30 s after the page is left |
| `fledgent-tools` | The 91 built-in MCP servers | First answer after 16 ms with 0.8 MB each, was 380 ms and 49 MB with Node |
| `fledgent-skills` | Checks and tests skills | Runs only on request |

### The window ends, a small icon stays

The usual way to keep an app beside the clock is to hide its window. The browser inside stays loaded then, for hours in which nobody looks. Fledgent ends the window and leaves `fledgent-tray`, which has no browser and no page.

- **It is told, it does not ask.** An open window sends a line when something has changed. Nothing is repeated.
- **Without a window it looks only while a session runs.** Then `fledgent-app` stays with it and answers every 5 seconds while a session works, and once a minute while none does. One answer takes about a millisecond. After the last session both rest.

### Two programs that still repeat work

`fledgent-memory` was one of them. It now takes size and time of every file from the listing of its folder, returns at once when all are the same as last time, and only opens the files that changed.

- **`fledgent-meter`** knows from its database which logs are unchanged, and still adds up everything and returns the whole list. It should keep the finished sums and send only what differs.
- **`fledgent-wait`** writes a sign of life every 3 seconds. Each of these writes looks like a change to all other waiting programs, so they read and check their project again. Two cost little and twenty would not. The sign of life belongs in a file or database of its own.

### Many thousands of memories

With 100 projects, `fledgent-memory` opened every single note at each start and kept all texts. Made-up memories of all kinds, before and after (December 31, 2026, Windows, 32 threads):

| | 1,000 notes | 16,000 memories | 112,000 memories |
| --- | --- | --- | --- |
| First answer of the program | 108 → 55 ms | 2.2 → 0.3 s | 12.8 → 1.6 s |
| Page is there | | 2.1 → 1.1 s | 12.3 to 21.9 → 4.0 s |
| Page is there for the very first time | | 2.5 s | 8.3 s |
| Look when nothing has changed | 22 → 11 ms | 195 → 40 ms | 1,594 → 150 to 290 ms |
| Memory of the program with the page open | 10 → 12 MB | 81 → 59 MB | 394 to 409 → 279 to 285 MB |
| The same after 2 minutes without a click | the same | 81 → 22 MB | 394 to 409 → 38 MB |

- **With more than 2,000 notes, a copy of the texts for each folder,** in a small SQLite file. Fewer are read so quickly that nothing is saved for them. A start opens a hundred files instead of thousands, and a virus scanner looks at each one. A first look that is stopped goes on where it was.
- **Texts are read when somebody asks for them.** Lists, links and comparisons use what was worked out once.
- **Then everything is also let go** after 2 minutes in which the page has only asked for news. The next click then takes as long as the first answer.
- **To find the project of a folder** went through all projects and asked the disk again for each. Now the folder is looked at once (`Around` in `engines/scan/src/scope.rs`), which also helps the costs and the storage page. That alone was half a second.
- **What is left:** with 112,000 memories the page itself stands still for about 2 seconds when it opens and when it searches. That is the drawing of the map and was so before.

#### A search in them

Until 0.16, a search went through all texts, and a memory needed every word. Now SQLite ranks them (FTS5), with one small index for each project. 16,000 memories in 100 projects, before and after (December 31, 2026, `npm run eval memory-speed`):

| | Before | After |
| --- | --- | --- |
| `freehand memory find` of an agent | 397 to 433 ms | 127 to 136 ms |
| On the page, in one project | 3.4 ms | 5 to 6 ms |
| On the page, in all projects | 13 ms | 57 ms, the very first time 560 ms |
| The right memory is among the first three, for 46 questions in other words | 0 | 34 to 45, with search words |

A search on the page takes a little longer and [finds far more](../evals/README.md#memory-search).

- **An index is only a copy.** Before each search it compares its notes with the files, and only what has changed is read again.
- **Nobody waits.** When another program is writing to an index, this search works without the file, in memory.
- **A command knows its project,** so it looks at that one and not at a hundred.
- **Ask the disk only about what somebody asked for.** To find out where the index of every project is took 10 ms, three times as long as the search in the right one.
- **An index is no news.** The first search made a folder for it. The page took that for changed memories and read all of them again, 412 ms once.

### One question for all folders

With sessions in several projects, `fledgent-app` asked `fledgent-live` once for each folder, and each question looked at the same programs, session records and logs again. Now one question names all folders, and what several of them need is read once. Twelve folders on a made-up computer went from 89 to about 17 ms per look (December 30, 2026).

- **A record is read again only when its time or size has changed.** The list of all sessions of Claude Code is kept between two looks.
- **A log with the same size has nothing new,** so it is not even opened.

### Three searches that found nothing new

All three were in `fledgent-live` or beside it, and were found by counting files and bytes, not by reading the code (December 30, 2026).

- **The titles of new sessions** were looked for on the whole disk every minute. Now the time between two looks doubles up to an hour, 29 looks a day instead of 1,440.
- **The database of Codex** was read with every look, 1.6 MB. Its header has a counter that changes with every write, so now three small reads decide if it is needed. That is 13 KB per look.
- **An index can make a question slower.** The same database has one for archived sessions, and SQLite read all 515 rows through it. `WHERE +archived=0` tells it not to.

### How to write one

1. **Compare time and size first.** Read a file only if one of them differs.
2. **Read on from the last position.** A log only grows, so the program keeps the position and reads new lines.
3. **Set a budget for watching.** The document check in `fledgent-wait` rests for at least 15 seconds and for 50 times as long as its last look took, so it never uses more than 2 % of a core.
4. **Ask Windows about single programs, not about all.** A list of all programs with their command lines took between 2 and 37 seconds while the computer was busy. `gauge.rs` in `engines/live` gets number, parent, start and use of all 500 programs in one question, and only new ones are asked for their command line. A list went from 160–420 to about 50 ms.
5. **Answer with changes.** Turning a large answer into text, sending it and reading it in Node often costs more than finding it.
6. **Use a second program for slow questions.** `fledgent-live` runs once for looks and once for the open conversation, so a long first look never blocks the page.

## Terminals and long chats

The cost of a session must depend on what is visible, never on how long the session already is. Chats of 600 MB and terminals that run for days are normal here.

### Terminals

- **Keep the picture, not the output.** `engines/term` holds the screen, its modes and 10,000 rows above it. A page that opens gets about 3,000 characters first, not megabytes.
- **Send only while somebody looks.** Ten busy sessions went from 27 to 0 ms/s in the background program.
- **Ask once per frame.** A minimised window then stops by itself, and a flood of 100,000 lines becomes a few pictures.
- **Never cut raw output.** The start of the output holds the modes of the client. Without them, a pasted text with several lines was sent as several messages.
- **Stay compatible.** Programs from before an update are still running. A new way of talking needs a new version number.

One agent on the Sessions page went from about 300 to about 65 ms/s, four agents from 473 to 192.

### Changing between sessions

A click on another session has to feel like a tab, however long the session is. These figures are the middle of three rounds on December 30, 2026, with a made-up computer and both versions measured in turns.

| After a click, in ms | Next picture | The terminal is there |
| --- | --- | --- |
| Short session | 40, was 72 | 39, was 89 |
| Session that works | 40, was 88 | 49, was 121 |
| Session with 9,500 lines | 40, was 88 | 55, was 227 |
| Back from the long one | 40, was 72 | 54, was 129 |

The longest step without a picture went from 123 to 20 ms. The first picture of the page took 24 ms before and after.

At rest, with something that works:

| In ms/s | Page | Graphics | `fledgent-live` |
| --- | --- | --- | --- |
| One session on the page | 132, was 188 | 73, was 107 | 27, was 90 |
| Four side by side | 261, was 333 | 103, was 192 | 28, was 97 |

- **Use the terminal again.** Making one costs a new graphics context, new fonts and new programs for the graphics card. `openScreen` in `lib/xterm.ts` keeps one spare for 60 seconds. It is thrown away when the theme or a client has changed its colors.
- **Make the first one before the click.** When the pointer reaches the tab, `prepareScreen` makes the terminal, gives it the size of the last one, and draws its letters out of sight. The page then has its terminal about 190 instead of 290 ms after the click. The size matters most: a new size right after the click waited up to 119 ms for the graphics card, which was busy with the new page.
- **Send the end first.** Of a long picture, `newest()` in `lib/picture.ts` takes the last lines, five times as many as fit. The rest follows after half a second, or at once when somebody turns the wheel. Both have the same screen, and a test compares them.
- **Write long text in pieces of 32 KB,** so that a click in between is answered.
- **Keep the old picture for up to 80 ms** until the new one is there. An empty box in between looks slower than it is.
- **One beat for everything that moves.** All paces in `lib/calm.ts` are multiples of 40 ms and start together, and new output of a terminal waits for the same beat while nobody types. Several things that change then need one picture instead of several, which is most of what the graphics save at rest.
- **The list has `contain: strict`,** so scrolling it does not lay out the rest of the page. One pass through the list takes 74 instead of 172 ms of layout. The pictures did not come more evenly than before, so the time for painting the rows is what is left there.
- **Check that both versions show the same before you compare them.** The first figures of this change were too good. A mistake had taken the state of every session away, so nothing in the list moved any more. The tests found it, not the measurement.

### The list of sessions

The list has to be as quick with thousands of sessions as with ten. Measured on December 30, 2026 with 43 open and 3,555 finished sessions and one conversation of 151 MB:

| Case | Result |
| --- | --- |
| Click on a session, a tab or the head of a day | 16 to 24 ms |
| Scroll through 3,000 sessions, and back at full speed | No picture later than 17 ms |
| Drag the scroll bar through all of them | No picture later than 9 ms |
| Open the conversation of 151 MB | Text after about 62 ms, up to 220 the first time |
| Scroll in that conversation | No picture later than 17 ms |
| Memory of the page | 16 to 28 MB |

- **What goes on and what is over are apart.** A working session changes every second, and thousands of finished ones do not. `liveRows` in `list.ts` is worked out again with every change, `dayRows` in `days.ts` only when something ends or is read.
- **A finished session stays the same object** (`doneOf`), so `memo` leaves its row alone when others come.
- **After a jump, draw what can be seen first.** `lib/rows.ts` draws only 120 pixels around it, and the rest 50 ms later. At full speed the time for one picture went from 58 to 9 ms.
- **Buttons are made when the pointer or the keyboard is at a row** (`useNear`). Before, they were half of all elements in the list, and nobody saw them.
- **Titles of finished sessions have one line.** Cutting a text after two lines was the most expensive part of a row.
- **Who is at the top stays at the top.** A session that needs the user comes in above all others, and would be hidden if the list kept its place there.
- **Only the first 10 working sessions animate.** `liveRows` assigns those places after filtering and sorting, before the visible rows are drawn. A search shares the limit across both tabs. Other rows use a still project icon (`StillBot`) or client logo. Finished sessions show the project name in its color.
- **Working projects move in the main menu.** Other projects move on hover. Previously, with 53 open sessions, 29 at work and 12 projects, pausing all the session icons and all menu icons except the one under the pointer reduced the resting page from about 640 to 120 ms/s. Those figures predate the current limit.
- **The very first scroll can have one late picture,** of 75 to 117 ms, while the graphics card prepares what it needs. A second one means that something else is wrong: with moving figures there were more, up to 100 ms, each time.
- **A script that asks on every picture changes what it measures.** Waiting for the terminal like that added a step of 100 ms that is not there without it.

### Chats

- **Read by position.** A chat is read in parts by its place in the log. The page gets the end first, and other parts when the user scrolls there.
- **Keep at most 12,000 rows** in the page. Rows far away from the reader are dropped and read again when needed.
- **Never let the view jump.** What the reader looks at stays in place when rows are added above or below it.
- **Search without an index.** Several threads read 7.4 GB in about 3 seconds. An index would cost disk space, and work after every line that an agent writes.

### What to test

| Case | Size | Must stay true |
| --- | --- | --- |
| Many sessions | 330 in the list, 1,500 old ones | Page work at rest about 10 ms/s, was over 400 |
| Many sessions at work | 53 open, 29 at work, 12 projects | Only the first 10 working sessions animate, and offscreen figures pause |
| Scrolling many sessions | 43 open, 3,555 finished | No picture later than 17 ms |
| One very long chat | 300 MB | No frame above 50 ms while scrolling, was up to 110 |
| Flood of output | 100,000 lines while the page is open | Typing stays immediate |
| Ten full-screen clients | 1.3 MB of output each | 0 ms/s while nobody looks, was 27 |

All six run with made-up sessions and a stand-in for the client, so they never use a paid plan.

## Databases and files on disk

The databases are small and fast. Time is lost by opening them too often and by looking at the same file many times.

### Saved projects and undo

On Windows on January 2, 2027, the full round trip for the window’s regular `list` request took **4.46 ms** with 12 unchanged projects, down from **20.73 ms** with 0.21.0. Both kinds of request took less than half the old time in every round.

| Request to a running app | 0.21.0 | Release 1 | Time saved | Rounds below half |
| --- | ---: | ---: | ---: | ---: |
| Send the previous mark and receive `unchanged` | 20.73 ms | 4.46 ms | 78.5% | 10/10 |
| Ask for the full list without a mark | 28.41 ms | 10.69 ms | 62.4% | 10/10 |

The earlier 87.5% figure measured only `Store::list`. That left out checking client settings, reading skill counters, preparing the window’s answer, hashing it and sending it. In a separate timing of 12 projects, checking client settings alone took about 3.7 ms and reading usage took 1.2 ms.

The first open moves inline undo into its own table in one write transaction. The project version changes so a window of 0.21.0 with an outdated copy must reload before writing. History and the policy revision stay unchanged. Steps written later by 0.21.0 go above the earlier steps on the next save or undo.

A poll now reads the project rows once and shares unchanged projects. It checks live data on each request, including worker activity, counters, file changes and permissions. Missing settings folders take one check each, and the database reads for all project views share a read transaction. When the project rows and live data match the previous answer, the app reuses its JSON and mark.

**Method.** Two release builds with LTO off and 16 code generation units ran side by side in `--session` mode. Each opened a separate synthetic 0.21.0 home with 12 projects, each with 12 skills, 120 history entries and ten inline undo steps. No project was manually saved after upgrading. The test checks that all 12 still have undo and verifies the stored rows after opening. It warms each session with five requests, then alternates which build goes first across ten rounds of 25 requests per build per response type. The table gives medians of the round averages. Each measurement includes the pipes and parsing the answer in Node. Startup, migration and drawing the page are outside the timing.

To repeat after building the current app, set `FLEDGENT_021` to the absolute path of the saved 0.21.0 app beside its helper programs and `FLEDGENT_TIME_LIST=1`. Run `node --test --test-name-pattern="time the complete" tests/upgrade.test.mjs`. The last two columns of each `list-ms` line give the old and new times in milliseconds.

### Files beside the database

Since January 2, 2027, each save also writes the changed instructions, rules or skills as files and compares all files of the project, see [Engines](ENGINES.md). Measured on Windows with 40 rules and 12 skills, while other agents were building:

| One save in the store | Before | With files |
| --- | ---: | ---: |
| No text has changed | 1.1 to 2.4 ms | 1.4 to 2.6 ms |
| One rule has changed | 1.1 to 2.4 ms | 9.8 to 20.3 ms |
| One skill has changed | 1.1 to 1.9 ms | 10.9 to 24.6 ms |
| The whole request in the app, instructions changed | 172 and 180 ms | 160 and 195 ms |
| The whole request in the app, no text changed | 137 and 173 ms | 137 and 170 ms |
| The list of all projects | 10.6 ms | 9.9 ms |

- **Where the time goes:** 9.3 ms for the new file, its way to the disk, the exchange and reading once more what was replaced. 3.5 ms for reading and comparing all 14 files. 0.5 ms for the note beside them.
- **Nobody waits for the files.** They are written after the transaction, so the database is free again after the same time as before.
- **The limit is 20 ms for one changed rule.** The middle of six rounds is 13.8 ms. Only one round, on a very busy computer, was slightly above it.

The first rows are the lowest and highest medians of six rounds of 60 saves, with both versions in turns. Build `time_save` in `engines/app/examples` in both versions to repeat them. The whole requests were measured twice, and their differences are smaller than those between the two times. For them and the list, set `FLEDGENT_TIME_SAVE` to the program of the earlier version and run `node --test --test-name-pattern="time a save" tests/written.test.mjs`.

**Files in the folder of a project cost the same.** Measured on January 2, 2027 on Windows, with 12 projects, 40 rules and 12 skills, in turns:

| | Managed by Fledgent | In the project, not in source control | In the project |
| --- | ---: | ---: | ---: |
| Save changed instructions, the whole request | 288 ms | 289 ms | 287 ms |
| Ask for news in the list, with this project open | 5.2 ms | 5.8 ms | 5.4 ms |
| `fledgent files`, from start to end | 53 ms | 62 ms | 52 ms |

These are the middle of ten rounds. Other agents were building at the same time, so single rounds took up to four times as long. Searching the files for keys at each save can not be seen in them. To repeat it, run `FLEDGENT_TIME_FILES=1 node --test --test-name-pattern="in each place" tests/project-files.test.mjs` with a release build.

**Files that count made nothing slower.** In turns with the version before, where files were only written: 227 instead of 225 ms for changed instructions, 209 instead of 199 ms when no text changed, and 12.2 instead of 11.8 ms for the whole list. Asking for news with 12 projects took 4.4 to 5.5 ms in three runs, and 4.6 to 5.2 ms before. The goal is less than 5 ms, which both reach only when the computer is not busy. The list never looks at a file.

**The screens made the list no slower.** It also says where the files of each project are and how many of them wait for somebody, all from the database. With 12 projects, in turns with the version before: 4.5 instead of 4.3 to 4.5 ms to ask for news with one project open, and 4.1 to 4.6 instead of 4.3 to 4.5 ms for the whole list, in three runs.

**One save of an editor is over in 10 ms.** On Linux, from the first to the last change of the file: `sed -i` 0.4, Emacs 0.8, Neovim 3.7 and Vim 10.5 ms at most. Node writes in one step. So a pause of 2 seconds before an edit is read is far more than one save needs. It only helps when somebody, or an agent, saves several times in a row. Editors on Windows were not measured.

### Databases

- **Open once.** A connection belongs to the program, not to a request. The app keeps a few open and lends them to its threads (`Pool` in `store.rs`).
- **Prepare once.** Keep a statement after its first use. `engines/app/src/store.rs` does this for all of its statements.
- **Many changes, one transaction.** Each transaction waits for the disk. A hundred single inserts wait a hundred times.
- **Use `WAL`,** so that reading never waits for writing. The main database has it already.
- **Signs of life do not belong in a shared database.** Each write there makes every waiting program read again.
- **Databases of the clients are read only,** with a short waiting time (400 ms in `fledgent-live`). If a client is writing, show the last known state.

### Files

- **Look at each file once per answer.** On Windows the virus scanner takes part in opening files, so many small looks add up.
- **Time and size decide** if a file is read. Its content is compared only where a mistake would be serious.
- **Read folders, not single files,** in Rust. Windows gives the time and size of every file together with the list of the folder, so no second question is needed.
- **Skip early.** `node_modules`, `.git`, `target` and hidden folders are left out before they are opened.
- **Write in one step.** Write a new file and rename it, so that nobody reads half a file and nobody needs a lock.

### What grows

| What | Why it grows | Limit |
| --- | --- | --- |
| Client logs | Every session, several GB | Storage page, only when the user asks |
| Cost database | One row per log, 13 MB for 720 sessions | None. Rows of deleted logs stay, so their costs stay counted |
| Picture of a terminal | Output | 10,000 rows per terminal |
| Temporary folders of Freehand | A session that is stopped hard leaves its folder. One computer had 185 of them, about 4 KB each | None yet. The next start could remove old ones |

## Client sessions

Every Claude Code, Codex or OpenCode session starts Fledgent's own programs with it. Their start time delays each session, and their memory counts once per session.

### Freehand

Freehand's first answer took 329 ms at every session start. An empty Python needs 34 ms, so most of the rest was Python translating its own source files again, because the archive held only `.py` files. With translated `.pyc` files next to them it took 196 ms. The files are built as "unchecked", because times inside an archive are not reliable, and the Python version has to match.

Since December 30, 2026 the app brings its own Python, so the version always matches, and its library has only `.pyc` files. The adapter also loads Pydantic and the tools only when it serves a session. Each command ran in a login shell, which reads the profile of the user every time. With Git Bash that alone costs 150 to 200 ms. Now the profile is read once per session, in `engines/freehand/login.py`. Median of 7 rounds, two runs, on Windows with Git Bash:

| | Before | Now |
| --- | --- | --- |
| Session knows its tools | 175 to 177 ms | 126 to 147 ms |
| A short command | 189 to 217 ms | 40 to 44 ms |
| A command in the first half second | 212 to 225 ms | 254 to 263 ms |
| A call of an MCP server | 249 to 294 ms | 203 to 226 ms |
| Asking for the version | 190 to 200 ms | 88 to 107 ms |

A command in the first half second is slower, because the profile is being read beside it. A model hardly ever asks that early.

Tried and not better: the library in one zip file, and one program made with PyInstaller. Both started slower than a plain folder.

Imports that only one tool needs belong inside that tool. The answer to "which tools do you have" should need nothing but the list of tools.

### Short commands

Hooks and skills call Fledgent's command line, and each call starts the program again. `--help` takes 19 ms, instead of 206 ms with Node on the same busy computer.

The command `fledgent` that `npm link` makes still goes through Node, because npm wants a script there. It costs about 65 ms more. Everything that Fledgent starts itself calls `fledgent-app` directly.

### MCP servers

- **One server per session is the rule of the clients,** so each megabyte counts as often as sessions are open. Ten sessions with a Node server of 56 MB hold 560 MB, ten of the built-in ones 8 MB.
- **Start late.** A server of the library starts when its first tool is used, if the client allows it.
- **Keep the list of tools short.** It costs time once, and tokens in every message.
- **End with the session.** A server whose client is gone has to notice it by itself and stop.

## Build, tests and install size

One test takes more time than all of the build. Slow checks are run less often, so their time matters for quality too.

### Tests

| Group | Sum of all tests, s | Longest test |
| --- | --- | --- |
| Routes | 254 | 201 s for "91 built-in schemas and 91 real calls" |
| First half of the others | 192 | – |
| Grown skills | 166 | – |
| Second half of the others | 153 | 38.6 s for "Node ends while an agent has nothing to do" |

- **Run the 91 real calls several at once.** They do not depend on each other and now run one after the other. With four at once, the test should take about a minute.
- **Shorten waiting with a setting.** The 38-second test waits for real rest times. A variable that makes them shorter, only for tests, keeps the check and drops the waiting.
- **Do not start more groups than the computer has room for.** Tests with a time limit fail when everything runs at once.

### Build

A normal build takes 1.3 seconds for the page. One changed Rust program adds 30 to 50 seconds, and `fledgent-app` more, because of `lto = "thin"` and `codegen-units = 1`.

- **While developing,** build with a profile that leaves both out. Keep them for the installed app.
- **Only changed programs** are built, and libraries they have in common are built once. After a change that touches several programs, they are still built one after the other.

### Install size

| Part | MB |
| --- | --- |
| Ten Rust programs together | 53.3 |
| Page with all its parts | 3 |

`node.exe` with 87 MB is no longer part of it. Most of the ten Rust programs contain their own copy of SQLite. One program with ten commands would hold it once. It would also be loaded from disk once, which helps the first start after a restart of the computer. The memory per running program stays about the same.

## What to do next

The first five are small changes, and the first three are felt every day. "Tried" means measured in a copy of the project. Every other gain is an estimate until somebody measures it.

| # | Change | Where | Gain | Effort | State |
| --- | --- | --- | --- | --- | --- |
| 1 | Start the background program before the window | `apps/desktop/src-tauri/src/main.rs` | Window with projects after 0.60 instead of 0.93 s | Small | Done on December 29 |
| 2 | Translated files in the Freehand archive | `scripts/engine.py` | 196 instead of 329 ms at every session start | Small | Done |
| 3 | One look at the files per project list, statements kept | `clients/routes.rs`, `store.rs` in `engines/app` | 27 to 40 % less per list | Small | Done |
| 4 | Memory program returns at once when no file has changed | `engines/memory/src/state.rs` | 105 to 12 ms per look when nothing has changed | Small | Done |
| 5 | Run the 91 real calls several at once | Routes test | 3.7 seconds instead of 3.5 minutes | Small | Done |
| 6 | Keep what was read of a project until it changes. Send the built-in tools once, then only changed projects | `engines/app/src/service`, `apps/ui/src/lib` | List close to 0 ms when nothing is new. About 70 instead of 262 KB, later almost nothing | Medium | First half done on December 30. A single list is not faster, several at once take half |
| 7 | Cost report keeps its sums and sends differences | `engines/meter` | A few ms instead of 290 to 376 | Medium | Not started |
| 8 | Load the pages of a project later | `app/AgentView.tsx`, `lib/part.ts` | None, although 437 KB less are loaded before the first picture | Medium | Tried, not taken. Only the Apps page is loaded later, because of its size |
| 9 | Mascot and project icons as HTML layers with `steps()` | `components`, `agentIcons.css` | About 1 ms/s. The number of pictures decides, not the layouts | Medium | Not taken. Fewer pictures instead, done |
| 10 | Sign of life of waiting programs outside the shared database | `engines/wait`, `engines/app/src/service/watch.rs` | Cost no longer grows with the square of the waiting projects | Medium | Not started |
| 11 | Remember the list of results until something changes | `engines/app/src/service/preview` | 30 to 60 ms less per question | Medium | Not started |
| 12 | Open the cards of **Details** and the details of a skill in two steps: first the frame, then what is in it | `features/overview`, `features/grown/Details.tsx` | First picture after about 30 instead of 60 to 80 ms | Small | Not started |
| 13 | One Rust program with ten commands | `engines` | Smaller install, SQLite once instead of six times | Large | Not started |

None of the open ones restarts the desktop window, so terminals stay open.

### From Node to Rust

Until December 29, 2026, the background program, the command line and the built-in MCP servers ran in Node. Now they are Rust programs, `engines/app` and `engines/tools`, and Node is no longer shipped with the app. It is only needed to build Fledgent and to run its tests.

| | With Node | In Rust |
| --- | --- | --- |
| Own memory of the background program after 180 questions | 62.3 MB | 8.7 MB |
| The same in the open window | 35.7 MB | 13.4 MB |
| First answer after a start | 588 ms | 211 ms |
| Project list | 23.7 ms | 16.3 ms |
| Short command, `--help` | 206 ms | 19 ms |
| First answer of a built-in MCP server | 380 ms | 16 ms |
| Memory of a built-in MCP server | 49 MB | 0.8 MB |
| Shipped with the app | `node.exe`, 87 MB | `fledgent-app`, 11 MB |

Old and new are from the same computer, in turns, on a copy of real data. The computer was fully busy with other work, so the times are longer than on a quiet one. What counts is the difference. Each part was compared with the old one on the same input before it replaced it, in several hundred thousand answers.

**What stays TypeScript:** the page (`apps/ui`), what the page and the programs have to agree on (`packages/contracts`), and the texts in both languages (`packages/i18n`). `scripts/contracts.mjs` writes the last two into `engines/app/contracts.json`, so nothing is written twice.

Three things made the MCP servers fast, and only one of them is the language. Windows needs far longer to open a file than a program needs to read it, so each file is opened once and all checks ask the opened file. Sizes come from the listing of a folder. And up to eight files are read at the same time.

## What was tried without gain

These ideas sound right and did not pay off here. Try them again only when something named in the last column has changed.

| Idea | Result | Look again when |
| --- | --- | --- |
| Bun instead of Node | First answer 221 instead of 306 ms, list 9 instead of 14 ms, but 36 instead of 22 MB at rest. It also runs code named in `bunfig.toml` and reads keys from `.env` in project folders | It needs less memory at rest. The two risks can be switched off with `--no-env-file` and an empty `--config` |
| Bun as a single file | First answer after 153 ms, 31 MB at rest, same risks | As above |
| `--optimize-for-size` for Node | A quarter less memory in the middle of the work, 1.5 MB less at the end, 2.4 times the processor time per list | The list no longer creates large answers |
| Heap limit `--max-old-space-size=48` | No useful gain, and the program can crash with large data | Never |
| Pages of a project loaded while the start page rests | 672 instead of 1,109 KB at the start, but the first picture after 172 to 176 instead of 170 ms. A project opens in 45 to 66 instead of 42 ms the first time | The page comes over a network |
| `contain`, `will-change`, `content-visibility` on rows, no rounded page, no shadows | No measurable difference | Never without a profile. The sheet of a [map](#maps), the scrolling [list of sessions](#changing-between-sessions) and the main menu above [moving figures](#animations) are other cases |
| Graphics settings of WebView2 | No measurable difference | A new major version of WebView2 |
| Waking the graphics card, or starting the browser before the window | Page after 1,032 and 901 instead of 900 ms (median of 6 starts in turns, January 1, 2027) | Never without a trace of the start |
| `--in-process-gpu` for WebView2 | Page about 300 ms earlier, but a crash of the graphics driver would then end the browser with the page | Microsoft calls it fit for use |
| Fewer graphics layers | No measurable difference | Never without a profile |
| `memo` and `useMemo` in React | Too small to measure on most pages | A profile shows long React tasks. On Running it did, and `memo` together with [`share()`](#answers-that-say-nothing-new) helped |
| Maps without dots, shadows, clipped edges or the picture of the wires | No measurable difference | Never without a profile |
| Reading each program's data only once in `fledgent-live` | No measurable difference | Hundreds of programs run at once |

Bun's own SQLite could not be used as a drop-in either: a database file stayed locked after it was closed, and one test failed because of that.

## Checklist for every change

A change is finished when the app costs no more at rest than before. Go through the part that fits.

**Page**

- [ ] Nothing moves forever, except through the slow clock, in a `crowd` with `sign`, or with `steps()`.
- [ ] Repeated questions use `useEvery`, `useLive` or `unseen()` and stop while nobody sees the page.
- [ ] What starts anew all the time is in `crowd` or `figures`.
- [ ] `npm run eval pages` stays below 60 ms/s for each page with 100 projects.
- [ ] A list that can have more than 100 rows uses `useRows`.
- [ ] A large new part loads with `part()`, and `tests/page.test.mjs` passes.
- [ ] An answer that takes longer than about 100 ms with real projects uses `useKept`, unless it is about what runs right now.
- [ ] What an answer brings goes through `share()`, and what nobody waits for through `startTransition`.
- [ ] After a click, the next picture comes within 50 ms, and no step takes longer than that.

**Background program**

- [ ] No request waits for a program or reads many files.
- [ ] A question that repeats is answered with changes only.
- [ ] A shared look at files belongs to one answer.
- [ ] Nothing keeps whole logs or long lines.

**Rust program**

- [ ] It returns early when time and size of all files are the same.
- [ ] It reads on from the last position.
- [ ] It ends by itself when nobody asks.

**Before and after**

- [ ] Both versions are measured in turns, with the same made-up data.
- [ ] The open app was measured for 20 seconds without touching it.
- [ ] All tests pass, not only those of the changed part.
