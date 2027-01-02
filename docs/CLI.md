# Fledgent command line

Run this once in the Fledgent folder, after `npm run setup`, to get the `fledgent` command in every terminal:

```sh
npm link
```

To remove it again, run `npm rm -g fledgent`. Without it, use `node dist/cli.mjs` in the Fledgent folder instead of `fledgent`.

Messages come in the language of your system, English or Vietnamese. To choose one yourself, set the environment variable `FLEDGENT_LOCALE` to `en` or `vi`. An agent that runs a command gets English.

Inside a project folder you don't need `--root`. These examples use a repo at `../shop`. `--root` can go before or after the command.

```sh
fledgent init ../shop --name shop --client claude
fledgent --root ../shop learn
fledgent --root ../shop pending
fledgent --root ../shop install claude
fledgent --root ../shop run --client claude
```

`fledgent --help` explains every command in your language. The names of commands, options and values are the same in both.

A command that finds that Fledgent has just saved something else reads the project again and goes on. So you can use it while the app is open.

| Command | Purpose |
| --- | --- |
| `init [DIR] [--name NAME] [--client NAME] [--files project\|ignored\|managed]` | Add a folder as a project. `--files` says where its instructions, rules and skills are, see `files use`. Without it, Fledgent keeps them. Without `--client`, it gets the installed client that most of your projects use. If none is installed, the command stops and says so |
| `list`, `show`, `guide` | List your projects, show one, print its current instructions |
| `learn [--source codex]` | Scan history, optionally from one client |
| `adopt ID`, `dismiss ID` | Accept or reject a proposal |
| `approve ID`, `revoke ID` | Pin a proven check command, or remove an item |
| `rollback` | Restore the previous instructions (up to 10 versions are kept) |
| `resource RULES.md` | Propose rules from lines such as `Rule: Use pnpm for workspace scripts.` |
| `auto on\|off\|status` | Control background scanning |
| `install claude\|codex\|opencode` | Install or update a client profile |
| `run --client NAME [--task TEXT]` | Open a client with the project's profile and tools |
| `run --client NAME --resume last` | Continue the last conversation in this project, or give its ID instead of `last` |
| `run --client NAME --resume ID [--fork] [--folder PATH]` | Continue a session of another folder in this project. `--folder` is where the session was started, and `--fork` goes on with a copy |
| `run --client NAME --optimize` | Let the client improve what this project has: its instructions, MCP servers and skills. It proposes first |
| `docs [add\|remove PATH]` | List the project's documents, or add or remove a file or folder |
| `docs read [FILE] [--query TOPIC]` | Draft skills from new and changed documents, or from one file |
| `docs every off\|hourly\|daily\|weekly` | Read the documents on a schedule |
| `docs test [NAME]` | Test the drafts from documents, or one of them, and add the ones that help. Uses the plan of your client |
| `docs stop` | Stop these tests |
| `docs accept\|dismiss NAME` | Add a draft without a test, or drop it |
| `grow sessions\|documents on\|off` | Let the project write, update and delete what it learns by itself |
| `distill FILE --query TEXT` | Draft a skill from one document in the repo |
| `accept`, `discard` | Accept or drop the drafted skill |
| `skills`, `skill NAME` | Export all skills as JSON, or print one |
| `kit`, `kit check` | List installed skills with grades. `check` also reads the history for their use |
| `kit find [WORDS]`, `kit install LINK [--client NAME] [--user]` | Search the skill market, or install a skill for this repo or all folders |
| `kit test NAME --confirm-usage` | Compare answers with and without a skill, using five calls of your plan |
| `kit remove\|restore\|keep\|unkeep NAME` | Remove a skill, bring it back, or never suggest its removal |
| `apps`, `apps show APP` | List the ready-made apps, or show what one of them brings |
| `apps new APP DIR [--client NAME] [--no-git]` | Make a new project folder with an app |
| `apps use APP [--client NAME]`, `apps remove APP [--keep]` | Set up an app in this project, or take it out. `--keep` leaves its skills and tools |
| `sync`, `sync show ID` | List what the instructions, skills and MCP servers of your clients do not have in common in this project, or show one of these mismatches |
| `sync solve --all`, `sync solve ID [--with NUMBER]` | Solve everything that is safe, or one mismatch. `--with 2` says that the second side counts. No file changes |
| `sync solve --all --rest newer\|most\|CLIENT` | Also decide where nothing shows the right side: the one that was changed last, the one that most clients have, or the one of a client |
| `sync auto newer\|most\|CLIENT`, `sync auto off` | Settle what differs later by this rule when a session starts, or let it wait for you |
| `sync leave ID`, `sync undo ID` | Leave a mismatch as it is, or open it again |
| `sync memory on\|off` | Let all clients of this project use one memory, or each its own |
| `files`, `files all` | Show where the instructions, rules and skills of this project, or of all projects, are kept as files, and what is wrong there |
| `files restore` | Give every file that can not be used its last good text again. What is in it now goes into `kept/` first |
| `files keep newer\|file\|fledgent [FILE...]` | Decide which text stays where you and Fledgent have changed the same one: the newer one, the one from the file or the one from Fledgent. Without a file it counts for all of them |
| `files use project\|ignored\|managed` | Keep these files in the project for everybody, in the project but not in source control, or with Fledgent. `--plan` only shows what would happen. `--join` also uses files that are in the new place already, `--agree SYSTEM` lets Fledgent add a rule that counts for more than this project, and `--no-key ID` says that a text is no password. Several names have commas between them |
| `files share [NAME...]` | Give others the rules and skills that Fledgent has learned here: all of them, or those with this text, name or file |
| `memory [NAME]` | List the notes of this memory, or read one |
| `memory find WORDS` | Search them. The best match comes first, and not every word has to be in it |
| `memory add KIND "TITLE" "TEXT" [--search "WORDS"]` | Write a note. `KIND` is `user`, `feedback`, `project` or `reference`. `WORDS` are other names that a search finds it by, with commas between them |
| `memory change NAME ["TEXT"] [--search "WORDS"]` | Give a note another text, more words to find it by, or both |
| `memory remove NAME` | Delete a note. The Memory page can restore it for 30 days |
| `messages on\|off` | Let the sessions of this project write to each other. Only you can change it, and no session can |
| `messages limit NUMBER\|off` | How many messages a session can send until you write to it. Without it there is no limit |
| `sessions` | List the open sessions of this project that can get a message. Agents with Freehand use `freehand sessions` |
| `send SESSION TEXT` | Send a message to one of them, by its ID or its title. It says whether the message was delivered, waits or cannot be delivered. Only a session that is open in Fledgent can do this. With Freehand it is `freehand send` |
| `mcp list\|enable\|disable NAME` | Manage MCP servers for this project |
| `costs [all]` | Report usage for this project, or for all your projects |

Try skill extraction without calling a model, using the bundled `docs` folder:

```sh
fledgent init docs --name doc-example
fledgent --root docs distill verification.md --query "worker integration tests"
fledgent --root docs accept
fledgent --root docs skills
```

The result should match [examples/skill_set.json](../examples/skill_set.json).
