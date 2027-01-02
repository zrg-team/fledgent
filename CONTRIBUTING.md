# Contributing to Fledgent

Thank you for helping. Open an issue before a large change, so we can agree on the approach first. The [vision](docs/VISION.md) says where Fledgent is going, and the [principles](docs/principles/README.md) say what has been decided and why. Run `npm run check` before you send a pull request.

## Development

```sh
npm ci
npm run check
```

`npm run check` type-checks, builds and runs the tests in temporary folders. `cargo test --manifest-path engines/scan/Cargo.toml` runs the unit tests of the history scanner, and the same command with `engines/clients`, `engines/meter`, `engines/skills`, `engines/live`, `engines/memory`, `engines/disk`, `engines/term`, `engines/wait`, `engines/tools`, `engines/find`, `engines/sync`, `engines/files` or `engines/app` those of the list of clients, the usage report, the skill program, the **Running** page, the **Memory** page, the **Storage** page, the built-in terminal, the program that waits, the built-in MCP servers, the search, the comparison of clients, the files of a project and the app itself. For `engines/app`, run `cargo build --examples` with the same path first: its tests use a small stand-in for a client. No client account and no Python is needed: the build brings its own, see [Python and Bash](#python-and-bash). On Node 22, set `NODE_NO_WARNINGS=1`, because Node's SQLite warning otherwise makes some tests fail and the run hang on Windows.

```sh
# macOS and Linux
export NODE_NO_WARNINGS=1
```

```powershell
# Windows PowerShell
$env:NODE_NO_WARNINGS = "1"
```

### Checks on GitHub

**Check Fledgent** compares a push with the last state of the branch that passed, and checks only what the difference can break. `scripts/checks.mjs` has the rules, and the summary of each run says what was chosen and why.

| What changed | What is checked |
| --- | --- |
| The landing page, notes, most of `docs`, tests that are started by hand | No code checks for these paths alone. Every push to `main` still checks release readiness. |
| The page, texts, tests, lists that the build makes of them | Linux, because they come out the same everywhere |
| A Rust program | All three systems, with the Rust tests of this program and of those that use it |
| Python, Bash, how the app is built, packages | All three systems, mostly without Rust tests |
| The checks themselves, every version number, or something that no rule knows | Everything |

- **To check everything,** start it by hand: `gh workflow run check.yml --ref BRANCH`. Do this after a repair that only changes a test for Windows or macOS, because such a push is checked on Linux alone.
- **GitHub evaluates every push to `main`.** Until a newer version has complete release notes and images, only normal code checks run.
- **Try an update** builds the desktop window on each system when GitHub finds a release ready to test. You can also start a trial by hand.
- **What is kept between runs:** the finished programs, which are small and change often, the compiled libraries, which are large and change only with a `Cargo.lock`, and Python and Bash. GitHub deletes what was not used for the longest time once it is more than 10 GB, so keep large things out of what changes often.
- **Every source control system** is installed for the tests on Linux (`scripts/source-control.sh`), because only the real program knows whether a rule works. A missing one fails the check. On your computer, a test without its program is skipped.
- **The programs in the check** are compiled faster than those that go out, without the slowest optimizations. **Try an update** and the release build the real ones.

### Desktop app

```sh
npm run desktop:dev
npm run desktop:build
```

A Rust program is compiled only when the content of its sources changed, or that of a program it uses. If one ever seems out of date, delete `engines/scan/target/release/built.json`, and Cargo checks all of them itself.

Build on the OS and CPU you are targeting. Output goes to `apps/desktop/src-tauri/target/release`, with installers in its `bundle` folder. Users of it need no Node.js, no Python and no Git Bash. Builds have no certificate of Microsoft or Apple. On a Mac they get a signature without a name (`signingIdentity` in `tauri.conf.json`), because without one a Mac with an Apple chip calls the app broken. The window of the `.dmg` shows what to do then. It is drawn in `apps/desktop/mac/window.html`. After a change there, run `node scripts/mac-window.mjs draw` on a computer with Chrome. Before you distribute a build, include the license notices of the dependencies.

With an Apple certificate, set `APPLE_SIGNING_IDENTITY` to your Developer ID. Tauri signs the window with it, but not the programs that lie beside it as resources, so `scripts/stage.mjs` signs those first. Without the variable nothing is signed.

### Publishing a version

**GitHub Actions handles the release.** Every push to `main`, including one that changes only a picture or the changelog, runs [Main checks and release](https://github.com/zrg-team/fledgent/actions/workflows/release.yml). It checks the pushed commit for all three conditions.

- The version in the root `package.json` is higher than the latest published GitHub release. Drafts and prereleases are excluded.
- `CHANGELOG.md` has a complete [release notes](#release-notes) section for that exact version, including at least one illustrated highlight.
- The banner and all referenced pictures exist under `docs/assets/releases/<version>/`.

If anything is missing, the workflow summary explains why it skipped the release. Push the missing files when ready. GitHub runs Rust checks first, then app tests. Only after both pass does it start the four update trials. A successful trial on every platform unlocks the signed installer builds. GitHub then creates the tag on the tested commit. It uploads the installers, release notes and `latest.json` to [GitHub Releases](https://github.com/zrg-team/fledgent/releases). The manifest uses `0.25.0` and the tag uses `v0.25.0`.

**The optional shortcut is `npm run release`.** Start from a clean `main` synced with GitHub. Commit and push any intended work first. Choose `patch`, `minor`, `major`, or enter a higher version with or without a leading `v`. Leave the answer blank to cancel. The command generates notes and pictures, synchronizes all version files, commits those changes and pushes `main`. It exits after the push. Follow the build on GitHub.

| Command | What it does |
| --- | --- |
| `npm run release -- --look` | Asks for a version and shows the proposed notes and files without writing or pushing anything. |
| `npm run release -- v0.25.0` | Uses an explicit version and pushes the prepared commit. |
| `npm run release:notes` | Prepares notes and images for the root version and writes a preview to `trial/release-notes.html`. You can commit and push them with the new root version yourself. |
| `npm run release:picture -- running` | Takes a custom screenshot of the demo for a draft. |
| `npm run release:try` | Starts a separate update trial on GitHub’s `main` without publishing. |

If the local push fails, review and push the pending commit. If GitHub cannot allocate a runner, use **Re-run failed jobs** in Actions. This keeps successful jobs from the same run and resumes the remaining stages without another push. The workflow checks the latest release again before publishing.

Installed apps find the new version the next time they are opened. A mistake in it is repaired with the next number, because an app never goes back to an older one.

- **The key.** An app installs only what has our signature. The public key is in `tauri.conf.json`. The private one is the secret `TAURI_SIGNING_PRIVATE_KEY` on GitHub. The owner of the project has a copy of it in `~/.tauri/fledgent-update.key`, where `desktop:release` finds it. **When it is lost, installed apps can never be updated again.** It never belongs in this repository.
- **The trial.** `.github/workflows/try-update.yml` installs one version and updates it to the next, on Windows, macOS and Linux, while sessions are running. It runs for a ready release or a manually requested trial. `scripts/try-update.mjs` installs and removes the app, so it runs only on the machines of GitHub.
- **Programs that keep running.** `fledgent-term`, `fledgent-wait` and `fledgent-tray` go on after the window has closed, and Windows does not overwrite a running program. So `installer.nsh` gives them another name first. A new program of this kind needs nothing more, as long as it is in `runtime`.

How it works and why is in [APP-UPDATE.md](docs/plans/APP-UPDATE.md).

### Release notes

People should see in a few seconds why a version is worth it. So its page on GitHub begins with a banner, one sentence and the downloads. Then come up to three highlights with a picture, and one line for everything else. The app shows only the sentence, the titles of the highlights and a link to the page.

```markdown
## 0.23.0

Answer your agents without leaving the map.

### Running is your control room

A question opens right on the map, and you answer it there.

![A question on the map with its answers](docs/assets/releases/0.23.0/running.webp)

### Also new

- **Paste images into tasks.** Agents see them too.

### Fixed

- **OpenCode shows that it works.** It was shown as resting while a command ran.
```

- **Notes are optional before running the command.** Without a draft, Fledgent uses the subjects of committed changes under `apps`, `engines` and `packages` since the last release. Use clear commit titles. A single unpublished draft between the last release and the root version moves to the root version.
- **To choose the wording**, edit the draft in `CHANGELOG.md`. Add a short line under **Also new** or **Fixed**. Start with what people can do, in bold. You can also write the opening sentence and up to three highlights. The command fills in missing parts.
- **Icons and the banner come by themselves** with `npm run release:notes` and with the release. An icon follows from the words, and the Bits on the banner from the first changes. To choose an icon yourself, write it in front. Only ✨ is looked up again, because it means that nothing fitted. The list is `areas` in `scripts/notes.mjs`.
- **Pictures** go in `docs/assets/releases/<version>`. The command builds the demo in memory and uses Playwright with Chromium, Chrome or Edge to photograph the relevant tabs with sample data. When a screen or browser is unavailable it draws a Bit illustration. Existing pictures linked in the draft for this version stay in place. For a custom picture, run `npm run release:picture -- team "Small app" --as members` and add the link it prints.

The command validates the result before committing. If there are no product changes to describe, add a line in the draft. The limits are 140 characters for the opening, 320 for each highlight and 180 for each list entry.

### Python and Bash

Two parts of the app are written in Python, and a session works in Bash. The app brings both, so nobody has to install them.

| Folder | What the build makes of it |
| --- | --- |
| `engines/python` | `dist/python`: CPython with Pydantic for this system and CPU, without the parts that nothing uses. About 40 MB |
| `engines/bash` | `dist/bash`, only on Windows: Bash and the usual tools, a small part of Git for Windows. About 24 MB. A session uses it only on a computer without Git for Windows |

`parts.json` in each folder has the address and the checksum of every file. The build downloads a file once into `engines/*/target` and refuses it when the checksum is different. For a new version, change the address and the checksums there, and the versions in `NOTICE.md`.

To try another Python, set `FLEDGENT_PYTHON` to its path. It needs Python 3.10 or later with Pydantic 2.

### Project layout

TypeScript code lives in `apps` and `packages`. Programs in any other language live in `engines`, one folder each. The only exception is the Rust window in `apps/desktop/src-tauri`, which belongs to the desktop app.

| Path | Role |
| --- | --- |
| `apps/ui` | React interface shared by the desktop and web versions |
| `packages/i18n` | Languages: texts, plurals, number and date formats, and error messages |
| `apps/desktop` | Tauri 2 window. It starts `fledgent-app` and talks to it |
| `packages/contracts` | What the page and the programs have to agree on: checks of requests and saved data, types, limits, apps and MCP servers. The build writes it to `engines/app/contracts.json` |
| `packages/viewer` | View of 3D files on the **Results** tab |
| `engines/app` | Rust program behind the window, the web interface and the command line, see [Background program](#background-program) |
| `engines/js` | Rust library for texts, numbers and patterns that have to come out exactly as in JavaScript, because the page or saved data have them in that form |
| `engines/clients` | Rust library with the list of clients, which all programs share, see [Clients](#clients) |
| `engines/files` | Rust library that writes instructions, rules and skills as files, reads them back and compares them |
| `engines/secret` | Rust library that finds keys and passwords in a text, for memories and for files that others would see |
| `engines/sync` | Rust library that finds what the clients of a project are told differently, see [the plan](docs/plans/CLIENT-SYNC.md) |
| `engines/scan` | Rust library and program that finds and reads session history |
| `engines/meter` | Rust program that counts and prices usage and checks plan limits |
| `engines/skills` | Rust program that finds, grades, downloads, installs and removes skills and counts their use. It also knows which programs this computer has and where projects are |
| `engines/live` | Rust program that shows which sessions, sub-agents, workflows and commands run in a folder |
| `engines/memory` | Rust program that finds what the clients remember, and adds, changes and removes it where each of them looks for it. It also finds what can be better there |
| `engines/disk` | Rust program that lists sessions with their size, and compresses, deletes and cleans up |
| `engines/find` | Rust program behind the search: it finds files by their name and their text, and ranks everything that has a name, see [Search](#search) |
| `engines/term` | Rust program that runs a command in a terminal and keeps what it shows. Each terminal has its own process, so an agent goes on while the app is closed |
| `engines/wait` | Rust program that waits in place of the larger `fledgent-app`, for work in the background and for open sessions |
| `engines/tray` | Rust program for the icon beside the clock. It stays when the window has closed, and shows when a session needs somebody |
| `engines/tools` | Rust program with the 91 built-in MCP servers, which only read the project they are started in, and with the server that loads other servers and skills on demand |
| `engines/learning` | Bundled Python components that turn documents and session history into skills |
| `engines/freehand` | Bundled Python program that gives client sessions their Bash tool |
| `evals` | Measures how well something works, such as the search in the memory. See [evals](evals/README.md) |

Inside `apps/ui/src`:

| Folder | Contents |
| --- | --- |
| `app/` | Window bar, main menu, header and tabs of a project, navigation and shared state |
| `features/` | One folder per screen or part of one: `activity`, `agents`, `apps`, `costs`, `demand` (the servers and skills beside the tool map), `documents`, `features`, `freehand` (**Tool Optimization**, the map of both optimizations), `grow`, `grown`, `guides`, `inbox`, `library`, `map` (how one skill was made), `mcp`, `memory`, `notices`, `optimize`, `overview` (the **Overview** tab), `preview` (the **Results** tab), `projects`, `result`, `running`, `search`, `settings`, `setup` (adding a project), `skills`, `storage`, `studio`, `sync` (what the clients do not have in common), `terminals`, `vault`, `work` (the pages of creative projects, see [Types of projects](#types-of-projects)) |
| `components/` | Small parts used by several screens, such as dialogs and notices, see [Pages](#pages). `components/shelf/` has the parts that the Skills and MCP pages share, `components/details/` the panel on the right, `components/report/` the charts, `components/canvas/` the map that all diagrams are drawn on, and `components/graph/` the map of dots that moves like real things |
| `lib/`, `services/` | Shared helpers, and requests to the local server or desktop shell |
| `i18n/` | Current language, language menu and saved choice |
| `theme/` | Themes, the colors made from their two colors, theme picker and saved choice |
| `demo/` | Sample data |
| `styles/` | Stylesheets, loaded in the order set by `index.css`. First comes what all pages share: `base.css`, `controls.css` (buttons, fields, chips), `surfaces.css` (cards, rows, popovers, dialogs) and `shell.css` (window, menu, rows above a page). Then each screen has a file. Pages follow the size of their own part of the window, so use `@container stage (…)` there and not `@media` |

### Pages

All pages are put together from the same parts, so a better part makes every page better. Look for one here before you write something new:

- **The row above a page** is `PageBar`: a name or the most important figures at the left, tools at the right, the main button last. Its buttons are `ToolButton`: `main` for the one that people come for or that waits for them, `soft` for one that only has something to offer. In a narrow window they keep only their icon, and then show their name as a tooltip. A page that is one large picture, like the memories, has the class `underBar`: it goes up to the edge of the window, and the row lies on it.
- **A list** is a `ul` with the class `rowList` and an `OpenRow` for each entry. Tables of skills or servers, with their filters and the market, come from `components/shelf`.
- **The panel at the right** is as high as the page and the row above it together, and has a border all around. Nothing of the page may run into it, neither a line nor a row. `DetailsFrame` makes the room, and what is open goes into a `DetailsPanel`, which begins with a `DetailsTitle`. A panel that is always there, such as the list of the memories, is a `Beside`. Below 700 pixels it stands below the page, and `useBelow` says so.
- **A new skill** that waits for the user is always a `ReviewCard`, whether it comes from sessions or from a document.
- **A choice** is `Choices` (a few, side by side), `Pick` (many, with pictures or words) or `Popover` (anything else below a button). A dialog is `Modal`, and the question before something that cannot be undone is `Confirm`.
- **Text that people read more often than they change** is an `EditText`. It never gets a box around it: while somebody writes there is only the caret. A pencil at its top right appears when somebody points at the text, and its tooltip says how it works. With `styled`, the text is Markdown and gets the same editor as the description of a task, `components/writing`. Leaving it saves, and Escape brings the old text back. A dialog that is filled in once keeps its fields.
- **Nothing moves away from below a click.** A field is left as soon as the button goes down, and the click is lost when the page gets shorter then. `afterClick` and `useStill` in `lib/afterClick.ts` wait until it is over.
- **A button with only an icon** needs `aria-label` and `data-tip`. With `data-when="icon"` the tooltip comes only while the name has no room.
- **Buttons at the foot of a page** get `data-foot`. Messages then appear above them, not on them.
- **Another page opens a memory,** or the field for a new one, with `askFor` in `features/memory/store.ts`.

`tests/interface.test.mjs` fails when Skills and MCP are made of different parts, when a button with only an icon has no name or no tooltip, and when a class in the stylesheets is used nowhere.

### Types of projects

A type decides where a project opens and which pages come first, and nothing else. Sessions, files, tasks and every setting are the same in all of them. `app/modes.ts` has one `ProjectMode` for each, and everything that leads to a page asks it: the tabs and their order on the keyboard, the search, the project switcher and the way back from the Overview. A project without a type, or with one that this version does not know, is a generic one.

To add a type:

1. Put its ID into `projectModes` in `packages/contracts/modes.ts`, and its name and purpose into the texts `modes.name_…` and `modes.about_…`.
2. Add it to `modes`. One that only has another order of the shared pages is done with that, as **Software** is.
3. Pages of its own go into `AgentPage`, `app/tabs.ts` (the icon) and the texts `app.page_…` and `app.tab_…`. Load them with `part`, so that other projects do not read them. `tests/modes.test.mjs` fails when a type has lost a shared page or has one twice.

Somebody who works on one thing after another gets the **work area**, `features/work`. It has the versions, the comparison, the approval and the chat, and a type only brings its `View`: how one version looks, and how a place in it is selected.

- **Versions are files.** `cover.png` and `cover-v2.png` are two versions of one work, see `name_of` in `engines/app/src/service/work.rs`. Nothing is kept beside them except a private copy of the file that a message was about, in `projects/<id>/copies/` of the data folder.
- **What the user decides is in files.** The type and the approved versions are in `project.json`, each version with its path and a sum of what is in it. Its time is different after a checkout, and the sum is not. An approval never allows anything to run. What was said is in the file of the chat. Give a new choice a field there too, and no table in the database: `about()` in `written.rs`, `KNOWN` in `engines/files/src/form/about.rs`.
- **A message takes along what was on the screen:** the work, the version with its time and size, and the place. The app refuses it when the file is no longer the same. What comes of it is linked to that message, whatever is open by then.
- **Nobody loses anything to a late answer.** A new version follows by itself only while nothing is selected, written or compared. When an agent writes over the file instead of making a new one, the chat says so and brings the earlier version back.
- **The chat is the one of the team,** with its `Composer` and `Questions`. They get a `WorkTalk`, which says who is asked and what about. Without a member it is the agent of the project itself, `_main`, which is never saved as a member. Each work, agent and client has a session of its own, and it is a usual one in Sessions and on Running.
- **Pictures and videos stand in a frame** that the preview server fills. `service/preview/work.txt` runs in it and only sends words: where somebody points, and which moment it is.

Open `dist/preview.html#types` to try all of them with sample data.

### Diagrams

The project map, the way of a skill, Freehand, Grown and Running are drawn on the same map, `components/canvas`. A page calls `useBoard` with a name for the arrangement and `usePorts` for its wires, and puts its nodes into `Canvas`:

- `{...port('hub', 'client other~')}` names a node and says where its wires go. A `~` means that a connection is not in use yet.
- `data-move="hub"` makes a node movable. Without it, it stays with the node or column it is in. `data-loose` is for an element that only holds others together, such as a session with what it runs.
- `flow` of `Canvas` says which wires show a light on its way, and in which direction.
- A node that is pointed at or connected with it has `data-lit`, the one with open details `data-chosen`, and all others `data-dim`. `pointing.ts` sets them without React, so use them in the styles and not in the code. A node far outside of the view has `data-away` and is not drawn.

What can be done on the page goes into `dock`, a bar that floats at the bottom in the middle, beside the buttons for the zoom. A map that fits is laid out so that neither covers a node.

The styles of the page say where the nodes are at first. Below a width of 1180 pixels the map gets `data-narrow`, so they can bring the columns closer together. Where somebody has moved them is kept in the browser storage, for each project and page. `board.ts` moves them without React, so only the wires are drawn again. `camera.ts` and `route.ts` have the arithmetic, and `tests/canvas.test.mjs` checks it.

**When something comes, goes or grows**, `motion.ts` compares where all nodes were with where they are: those that are still there glide, new ones come out of what they belong to, and a picture of the others fades. This works for every map, as long as `usePorts` is told about each change. `data-glide="name"` does the same for something that is neither a node nor movable, such as a line of text. Do not animate the place of a node in the stylesheets, and keep the height of a card the same while only its text changes.

**Grown** shows the way of every skill: from its source to a draft, its test and the project. `features/grown/ways.ts` makes one list out of the drafts, the tests and what the project has, and `growing.ts` adds the rules and the check commands, because for its user everything that grows is a skill. The Grown page, the **Grown** card on the project map and the number on the tab all read that list, so a new state belongs there first. A skill keeps its key from the first draft on, so its row stays in its place while its state changes. `tests/ways.test.mjs` and `tests/overview.test.mjs` check this.

**Running** is a `live` map (third argument of `useBoard`), because its nodes come and go by themselves. There a node that is dragged along its column changes its turn (`order.ts`), and one that is put elsewhere is free: its column closes up, and it steps aside while something else needs its place (`dodge.ts`). So cards never lie on each other and leave no holes. `ownRuns.ts` makes a session out of what Fledgent itself asks a client, so the map, its details and the list in **Sessions** show it like every other one.

**The map of memories** is different, because hundreds of dots move at once: `components/graph` draws them as one picture on a canvas. `physics.ts` has the forces. Dots push each other away, lines pull like springs, everything sinks to the middle, and after a moment all of it is at rest. The same dots and lines always give the same picture. `board.ts` has the mouse, the keys and the arrangement, with the same buttons as the other maps, `paint.ts` draws, and `names.ts` finds out which names have room. With **Use**, `orbits.ts` gives each dot a seat, the most used one nearest to the middle, and each circle a side of its own. The seats pull only softly, so lines and hands still move the dots. When the numbers change, the new places are worked out on a copy (`Physics.twin`) and all dots then go straight there, because forces that start again would make the whole map swing. A picture that comes while the map opens waits for its turn. `replay.ts` plays what happened and only says how warm and how large each dot is at a moment. Nothing is drawn while nothing moves. `tests/graph.test.mjs` checks the forces, the names, the colors, and how the map opens.

The colors explain what belongs together. Each hub has a hue (`features/memory/hues.ts`), `kin.ts` puts its dots in an order in which linked ones are next to each other, and `inks.ts` makes a color of both: the place in this order turns the hue a little, and more lines make it stronger. So keep every color of a dot in `inks.ts`, where a test checks that it can be seen on each theme. `paint.ts` draws everything of one color at once. That is what makes many colors as fast as one. Use it only for a net of equal things, and `Canvas` for everything that has a direction or a content of its own.

### Background program

`engines/app` answers every question of the page and of the command line. One folder has one job:

| Folder | What it does |
| --- | --- |
| `command/` | The command line, the connection to the window (`session.rs`) and the web interface (`ui.rs`) |
| `service/` | The requests of the page, long work with its progress, the background process that learns |
| `clients/` | Settings of the clients, MCP servers, protected keys, and how a client is started |
| `history/` | What may be kept from sessions, and the questions to `engines/live`, `engines/memory` and `engines/disk` |
| `learning/` | Drafts of skills, their tests, rules and documents. `runs/` asks the clients |
| `terminal/` | The terminals inside the app |

The page sends the version of the project that the user looks at, and a change is refused when somebody else has saved in between. A command has nothing on a screen that this could protect. So it changes a project through `ask()` or `ask_with()` in `command/mod.rs`, which read it again and repeat. Each command has a line in `command/help.rs`, and its explanation is `help_…` in `command.ts` of each language.

`store.rs` has the database. `home.rs` has the `World`: where data, programs and the home folder are. Every function takes it from there and never from the environment, so tests run side by side with a home of their own (`testing.rs`).

- **Add a request:** describe it in `packages/contracts`, run `npm run build`, add it to `service/asks.rs`, and answer it in `service/`.
- **Ask a client something:** use `Run::ask` in `learning/runs`, and give the question a name with `about`. Then everybody sees in **Sessions** and on the **Running** page what is asked and answered, and can stop it. The function that starts the client is private there, so nothing can ask in secret. See [the record of a run](docs/ENGINES.md#the-record-of-a-run).
- **Saved data keeps its form.** Older versions and other programs read the same database, so fields stay in the order of `packages/contracts`.

### Clients

What is special about a client is in files of its own. All other code asks them what the client can do, and never which one it is. So a new client is a few new files and two new lines:

- **For the page and everybody else:** `packages/contracts/clients/<id>.ts`, and its name in the list of the `index.ts` beside it. It has the name, the logo, the colors, the command and the tools. `types.ts` explains each field, and what a file leaves out is something that the client cannot do.
- **For the programs:** a line in `engines/clients/src/lib.rs`, and a `src/clients/<id>.rs` in each program that `cargo check` then asks for. The questions are in the trait `Own` of the `mod.rs` beside it. An empty answer means that the client cannot do it, and that is enough for a start everywhere except in `engines/app`, which has to know how the client is started.
- **Texts,** only where the general one would be wrong: `packages/i18n/locales/<language>/<id>.ts`, see `ownText` in `lib/clients.ts` of the page.
- **Installing it,** for people without any client: `get/<id>.ts` beside the file of `packages/contracts/clients`, and its name in the list there, has its logo, the pages of its maker, the command for Windows and for the others, the folder it goes to, the accounts it works with and how each of them signs in. `features/setup/GetClient.tsx` shows them, and `clients/get.rs` of `engines/app` runs them. People sign in with a terminal of their own or on the page: `sign_in_line` writes the command so that a terminal finds the program that was installed just now. Each account needs a text `get_<account>`. Only use commands from the documentation of the maker, and try them in an empty home folder. `preview.html#nobody` shows the page with a sample.

**What a client asks the user:** `engines/live/src/clients/<id>.rs` finds it in the log. `engines/app/src/clients/<id>/asks.rs` reads the lists on its screen and knows which keys answer them. `clients/dialog.rs` has what they share. Record the screens of the real client in the folder `screens` beside it, without names of people, because the tests read them. Press a key only when the screen shows what it is for, and return an error for everything else.

**Letting somebody choose a client:** only those on this computer are in the list. `lib/here.ts` of the page is the one place that knows them: `clientsHere(a)` for a project, `useClients()` of `lib/useClients.ts` for a page about the whole computer, and `usualClient(a)` for the one that is chosen at first. The second argument, or the only one of `useClients`, adds clients that have to stay in a list, such as those whose sessions a filter can show. Draw them with `components/ClientPicker`, which has three looks: a list to open, names side by side, or only logos. With one client it shows nothing, because there is nothing to choose. Any other look asks the same functions. `preview.html#only=codex` is a sample computer with just that client, and `tests/here.test.mjs` fails for a list of clients that does not ask.

Both lists have the same order, and every page shows the clients in it. The ID is in saved files and in requests, so it never changes. Check what you write there with the real client, and write its version beside it: the documentation does not always say what a client does.

`tests/clients.test.mjs` keeps it that way. It fails when shared code names a client, except in the places that it lists with a reason. It also adds a made-up fourth client that says as little as possible, which is a good example to start from. With `FLEDGENT_TEST_RUST=1` it compiles all programs with that client too. This takes some minutes the first time, so `npm test` leaves it out, and GitHub does it whenever it runs Rust tests.

### Search

`features/search` is the box behind Ctrl+K, and `engines/find` does the comparing. It uses [frizbee](https://github.com/saghen/frizbee) for names and the file walker of [ripgrep](https://github.com/BurntSushi/ripgrep). [PERFORMANCE.md](docs/PERFORMANCE.md#the-search) has the trial that chose them.

- **Names** that only the page knows, in the language of the user, are collected in `useKnown.tsx` and sent along with the question. To make something new findable, add it there. Other words that find a page or an action are its `words_…` in `search.ts` of each language, first the most likely one. When you rename something, put its old name there. A new page without them fails the type check.
- **Files** are found by `files.rs` and `lines.rs`. The page only names the project, and `service/find.rs` of `engines/app` adds the folder. So no request can look into another folder.
- **The order** comes from the best hit in each group. As results arrive, `rank.ts` puts matches that contain every search word ahead of short forms and typos. It uses the scores from `fit.rs` and `lines.rs` where available. A row chosen with the mouse or keyboard stays selected when its group moves.
- **Opening a hit:** `open.ts` goes to the page, and `want()` in `lib/wanted.ts` tells that page which entry to show. A page takes it with `useWanted()`.

`tests/search.test.mjs` checks the whole way with real folders, and the unit tests in `engines/find` the order of the hits.

### Memory

`engines/memory` knows where each client keeps what it remembers. In `src/clients` there, `claude.rs` has the folders of notes, rules and sub-agents, and `codex.rs` the notebook. `claude/folder.rs` finds the project that a folder of notes belongs to, because Claude Code only keeps a shortened name of it. `notes.rs` has the form of a note, and `block.rs` the part that Fledgent writes in an `AGENTS.md` or `CLAUDE.md` for all projects. The file of a client in `engines/app/src/clients` says where the folders are and what is turned on. When a client changes its memory, change it in these two files, and check it with the documentation and with the real client.

- **The texts of notes do not stay in memory,** because there can be many thousands. With more than `FEW` in `state.rs`, `texts.rs` has a copy of them in one small SQLite file for each folder, and `gist.rs` works out what lists, links and comparisons need. Ask `Index::said` for a text, or `Index::each` for many. Take the old text before you change a file, and call `moved` after a change that keeps the time of a file. The files of the clients are what counts: every copy can be deleted and is made again.
- **What a client writes by itself is never changed** when it says so, as with the notebook of Codex. A correction goes there as a note.
- **Nothing in a repo is written**, and no `AGENTS.md` is made that would hide the `CLAUDE.md` of another client.
- **Every change can be taken back** (`kept.rs`), unless something else has changed the same file since then.
- **Somebody else can have changed it.** Each save names the version it was made from (`seen`), and nothing newer gets lost.

**How memories are used** comes from the logs of the sessions, in `src/uses`. Each part does one thing:

- `logs.rs` reads in a thread of its own what is new in each log since the last look, and only lines that can have a call in them (`signs()` in the file of a client). `row()` in the same file says what a line has done. For a new client these two are enough, or `database()` if it keeps its sessions in one.
- `trail.rs` turns a call into notes that were opened or changed, and `shell.rs` reads commands for that: variables, loops, `cd`, scripts in Python or Node, and `memory` of Fledgent. When it cannot tell, it counts nothing.
- `store.rs` keeps that in `uses.db`. It has paths, times and sessions, never a text or a command. When you change what a line means, raise `VERSION` there, and all logs are read again.
- `count.rs` matches the paths with the notes of a place and counts. Two notes are tied when they are opened together more often than chance explains, and `circles.rs` finds the groups (the method of Louvain). The same logs always give the same circles.

On the page, `features/memory/use` has all of it: `useUses.ts` asks for the numbers, `model.ts` has the bars and the story of a replay, `UseSection.tsx` the part in an open memory. Whatever is arranged by the numbers takes `calm` from `useUses` and not `used`, so it only changes when somebody would see a difference. `tests/uses.test.mjs` goes the whole way with made-up logs, `tests/graph.test.mjs` checks seats, sizes, bars and the replay, and `tests/memory-use.browser.mjs` the clicks and keys in a real browser.

**One memory for all clients** is the choice `sync.share` of a project. `base()` in `state.rs` then gives one folder for all of them, and `known.rs` what a client does not know yet. No other code asks who shares: a note simply belongs to every client. `clients/profile.rs` in `engines/app` tells a session about it, and `command/memory.rs` answers it. A new client has nothing to do for this. If it keeps notes itself, `notes()` and `way()` in its own file say so, and if it tells its programs which session they belong to, `session_name()` does. [The plan](docs/plans/CLIENT-SYNC.md) has the reasons.

**Mismatches between clients** are found by `engines/sync` and `service/sync` of `engines/app`. The library compares texts and settings, and never names a client. `service/sync` brings them from `clients/guides.rs`, `clients/routes.rs` and `engines/skills`, and says which side is right and what is safe. For a new client, `guides()` and `servers()` in its own file are enough. `only()` there has the words that say an instruction is about this client alone, such as the name of its folder. `tests/sync.test.mjs` has a project with one mismatch of each kind. On the page, `features/sync` decides which of them count, and `tests/alike.test.mjs` checks it.

**Adding a project** is `features/setup` on the page and `service/setup.rs` in `engines/app`. `model.ts` says what is chosen and what a rule would do, without any part of the page, and `finish.ts` turns it into one request. `looks.ts` asks about a folder, and `store.ts` keeps what was not finished. A new switch goes into `autos` in `model.ts`, `Powers.tsx` and `SetUp` in `packages/contracts`. `tests/setup.test.mjs` checks the request, and `tests/adding.test.mjs` the page.

**Optimize** has three parts, and each does one thing. `tidy.rs` decides what can be compared and what becomes of each proposal by itself (`fate`), keeps the proposals and makes the changes. `tidy/ask.rs` writes the questions, reads the answers and says for each proposal what goes, what comes and whether that is safe. It never changes a note. `engines/app/src/service/tidy.rs` lets the client answer, with progress and **Stop**. What the client is told is in `find.md` and `check.md`. How all of it was chosen and what it costs is in [How memories are optimized](docs/MEMORY-OPTIMIZATION.md).

- **A model never has the last word.** What the rules in `facts.rs` cannot find again word for word goes into a second question, and then to the user. Do not make them more generous to save that question.
- **The same memories and answers always lead to the same question.** So nothing has to be remembered between two questions, and an answer is found again by its question. Use only collections that keep their order there.
- **Nothing is written that was not shown.** A change belongs to the memories as they were in the question, and ends when one of them changes.
- **What runs alone has a limit:** the numbers are at the top of `tidy.rs`.
- **Where it runs alone is the user's choice:** `tidy.json` has one for all places, and one for each place where the user wants it otherwise. `engines/memory` writes that file. `engines/app/src/service/tidy.rs` only reads the choice in it, so a project shows whether it is on while the program for memories rests.

`apps/ui/src/features/memory` has the page for all projects and the tab of one, and `tidy/` in it the panel of **Optimize**. `packages/i18n/locales/<language>/cues.ts` has the words by which the page guesses what a sentence is about.

### Overview and instructions

`features/overview` draws the two views of the **Overview** tab. `Summary.tsx` displays the project summary and `Board.tsx` draws the four columns of the map. Both share project data from `useWhole.ts`. Each map node has its own file. Keep to these rules:

- **One flow from left to right.** Nothing goes below the map or around it, and no wire goes back.
- **A node opens in its place.** `folds.ts` knows what is open. Nothing opens a panel or another page, except for a link that has the name of that page.
- **The usual next step is a button on the node,** made with `Quick`. It does the work right there and says what came of it.
- **What waits for the user** comes from `waitingOf` in `model.ts`, for the button at the top and for its list. With learning by itself on, nothing of what grows is in it.
- **Only what is seen is asked for.** A figure that changes rarely is read rarely, see `useWhole.ts`.

The file of a client in `engines/app/src/clients` says which files with instructions it reads by itself, and `guides.rs` makes one list of them. When a client changes its rules, change them in its file and in `tests/optimize.test.mjs`, and check them with the real client.

**Optimize project** starts a normal session with `--optimize`. That flag reaches the Bash of the session through `engines/freehand`, and only then does `engines/app/src/command/manage.rs` allow `freehand instructions set`, `freehand mcp add` and `freehand skills add`. What the session is told is in `engines/app/src/clients/profile.rs`.

### Apps

An app is one file in `packages/contracts/apps`, added to the list in its `index.ts`. The type check then asks for the rest:

- **Texts** in `packages/i18n/locales/<language>/appText.ts`: name, one line, what it does, three results and three requests of at most 128 characters. The first request must give something to look at quickly.
- **A cover** in `apps/ui/src/features/apps/covers`, a small scene drawn in code that shows the result. It must look right when it stands still.
- **Skills.** Read them, and install them once with `fledgent apps new APP DIR`. They need grade A, no key and no account. If there is no good one, write it in `engines/skills/bundled`: it is built into the Rust program, and a test checks its grade. Each skill works alone, so scripts that several of them need, such as `browser.mjs`, `survey.mjs` and `steps.mjs`, are copied into each. Change all copies together: a test compares them. A bundled skill names no client. Where a page of it has the line `<!-- clients -->`, `bundled.rs` writes what each client says in `adds_server()` of `engines/skills/src/clients`.
- **Instructions** of at most 3,000 characters or so. Say how to work, how to prove that the result is good, what to choose when a request leaves something open, and what to hand over. Every command in them has to work.

`apps/ui/src/features/apps` has the gallery, the page of an app and the **Apps** tab of a project. `engines/app/src/service/apps.rs` sets apps up and removes them, and `tests/apps.test.mjs` checks that.

What came out of the work is shown on the **Results** tab of a project, `apps/ui/src/features/preview`. The Rust program `fledgent-scan results` finds the files, `engines/app/src/service/preview` gives them out on a local port of its own and starts websites, and `packages/contracts/review.ts` is the script inside the shown page that reports mistakes and clicks. What one session has made is found by `fledgent-live made` from its log, together with `results.rs` of `engines/scan`. It is shown by `SessionResults.tsx` beside the session, and `features/terminals/files.tsx` makes the names of these files clickable. 3D files are drawn by `packages/viewer`, which is built into `dist/model.js` and loaded only for them. `tests/preview.test.mjs` checks them.

### Colors and themes

`styles/theme.css` has all colors as variables. Use those, never a color of its own: it would be lost on some themes, and `tests/theme.test.mjs` finds it. Only pictures, such as the app covers, keep fixed colors. What can be used takes `--rest`, `--hov` and `--sel` as its background, lines are `--hair`, `--hair2` or `--line`, and shadows are `--lift` or `--float`. For any other thin layer use `rgb(var(--veil) / 7%)`. The color of a client is `--k` in everything that has `data-client`. The accent color is for the main button and for what works right now, and `--caution` for what waits for the user or needs a look.

- **Add a theme:** add its background and accent to `theme/presets.ts` and its name to `theme.ts` in every language. `theme/palette.ts` makes the other colors, and the test checks that text can be read on them.
- **Add a variable:** if it depends on the theme, add it to `names` and `paletteOf` in `theme/palette.ts` and to the first block of `theme.css`. If it only depends on dark or light, add it to both blocks of `theme.css`.
- **Keep a part dark** on every theme: give it `data-scheme="dark"`.

### Project files

The **Files** tab lives in `apps/ui/src/features/files`. It loads TanStack Virtual when the tab opens and CodeMirror when a source file needs it. A range of siblings occupies one entry in the tree index. The Rust module `engines/app/src/service/files.rs` returns up to 1,024 names at a time. Its `lines.rs` indexes large text incrementally and serves 128 rows per request, splitting exceptionally long lines at UTF-8 character boundaries. The authenticated app channel carries source and edits. Rendered previews use the existing Results server. The terminals at its bottom are `Shells.tsx` and `useShells.ts`. Only the chosen one is drawn, and none starts by itself. A new kind of shell is one entry in `engines/app/src/terminal/shells.rs`. Run `node --test tests/files.test.mjs tests/shells.test.mjs` after a build to exercise the tree, the Rust requests and a real shell.

### Speed and memory

The app is open all day beside working agents, so what a page costs while nobody touches it counts most. [docs/PERFORMANCE.md](docs/PERFORMANCE.md) has the limits, how to measure, what each part costs and what to do next.

- **Endless animations** in the stylesheets are taken over by one slow clock, `lib/calm.ts`. The browser would draw the whole window for them up to 120 times a second. Write them as usual, and pass an animation made in code to `calm()`. One that ends is not touched. Figures that are out of view stand still by themselves.
- **A rule with `:has()`** ends with a class or an attribute, never with `> *` or `> button`. One wrong rule slows down every page, so `tests/interface.test.mjs` refuses it. The same goes for a rule below `[data-narrow]`: give what can go on a narrow map the class `onlyWide`.
- **Slow answers** are kept with `useKept()` from `lib/kept/kept.ts`. The page shows the last one at once, also after the next start, and only what is new comes in softly. Never keep what runs right now. [When to use it](docs/PERFORMANCE.md#kept-answers).
- **Answers that repeat** go through `share()` from `lib/share.ts`, so that nothing is drawn again for the same news. Put functions and values that go to a `memo` part through `useSteady()`.
- **Parts of the page:** `scripts/ui.mjs` builds one file for the first picture and others for what is needed later: the terminal, the Apps page, the demo and each language. `part()` in `lib/part.ts` makes such a part. `tests/page.test.mjs` fails when the first files get too large, or when a large part slips into them.
- **Work in the background program** should be short. Anything that reads many files belongs into a program of its own under `engines`, and what is found on PATH comes from `on_path` in `engines/app/src/programs.rs`.

### Languages

Texts live in `packages/i18n/locales/<language>/`, with one file per screen. English is the reference: a missing or misspelled key in another language fails the type check. A text for the user anywhere else in the page, in `packages` or in `engines/app` fails `tests/i18n.test.mjs`. What only agents read stays in the code, in English, and that test has a list of it.

- **Show a text:** add it to every language, then call `t('inbox.title')` from `useI18n()`. Use `fmt` from the same hook for numbers, prices and dates.
- **Return an error:** add it to `errors.ts`, then return `fault!("code")` in Rust. The page and the command line translate the code.
- **Print something in the terminal:** add it to `command.ts`, then call `Say::new(world).say("command.name", …)` in Rust. `scripts/contracts.mjs` lists the groups of texts that the programs get.
- **Add a language:** copy `locales/vi`, whose files are type-checked against English, to a new folder. Translate it and register it in `locale.ts`, `cues.ts`, `catalogs.ts` and `catalogs.browser.ts` of `packages/i18n`. The language menu picks it up. The page only loads the language it is shown in, so `loadLocale` has to be done before another one is used.

There is also an [interactive architecture page](docs/Fledgent-Architecture.html). Download it and open it in a browser. The project structure follows the [Memorall desktop app](https://github.com/zrg-team/memorall/tree/main/apps/desktop).
