# Team

[The team](team-ui-mock.html#team) · [One member](team-ui-mock.html#member) · [What it is told](team-ui-mock.html#told) · [Give out tasks](team-ui-mock.html#assign) · [Ask everyone](team-ui-mock.html#ask) · [The wardrobe](team-ui-mock.html#wardrobe)

**A project can have several members. Each one has a job, and starts with its own system prompt, skills, MCP rights and memory.** You give them tasks, you ask all of them at once, and you recognize each one by its hat and clothes.

Choose a reviewer once, give it rules for the project, then start a new session with the same reviewer whenever you need it.

**Team is the only new page.** Keep the project header compact. Members appear where you choose an owner, start or review a session, manage notes or respond to a request for permission.

The mock uses sample data and resets on reload. It predates the [six decisions below](#your-decisions). Follow those decisions wherever the mock differs.

![Six members of one project: builder, reviewer, tester, designer, writer and release lead](team-members.png)

## Implementation status

Open **More → Team** in a project. Pick a ready team, inspect a member’s instructions and choose **New session**. Projects with Tasks enabled also offer **Give a task**. Assignment alone starts no client. The app keeps the roster, question history and session links across restarts. The mock links below still open sample data.

- The [Team page](../../../apps/ui/src/features/team/Team.tsx) loads on demand. It has six ready teams, 24 roles and 27 built-in skill procedures. Members inherit the project character unless you pick another one. The wardrobe has 48 characters. Existing project icon choices stay in the original picker.
- The [panel of a member](../../../apps/ui/src/features/team/MemberPanel.tsx) reads like a page about somebody, and not like a form. Name, role, instructions, rules, notes and own skills are text: click on it and write. No box appears around it. A pencil appears at the top right of a text that you point at, and says how to edit it. Instructions, rules, notes and own skills use the editor of the task descriptions, with Markdown and a bar of styles for selected words. A rule is a single line, so it has only bold, italic, strikethrough, code and links. It is saved when you leave it, and **Escape** brings the old text back. **Undo** at the top takes back the last change. Skills, servers and memory are one line each, and open on a click. The mock and [its picture](team-member.png) still show the first version, with a field for each text.
- A member keeps [its sessions](../../../apps/ui/src/features/team/sessions.ts). Its card and its panel list the first few, and in a team of more than 12 a card lists only one. What waits for you comes first, then what works, then what is ready, and below that what is over, newest first. Of finished sessions with the same title only the newest is there, and of finished answers to questions as well, so a request that runs every night leaves room for the others. **All 100 sessions** below them opens Sessions with only those of this member, where they are sorted by day and can be searched. Its name stands above the list like any other [filter](../../../apps/ui/src/features/terminals/filter.ts), and a click on it brings back all others. A click on one session opens it, whether it runs in the app, in another window or is only on the disk. The engine sends no more than eight sessions of each member to this page, and the number of all.
- The [message queue](../../../engines/app/src/team/rounds.rs) dispatches up to three turns concurrently. Each member has one persistent [project terminal](../../../engines/app/src/service/open.rs) per chat. Subsequent turns use the same terminal after the client becomes idle. The [chat observer](../../../engines/app/src/team/rounds/chat.rs) reads conversational text from that session’s log. It tracks what each member has seen, including peer replies still in progress when a turn started. Recent replies arrive on the next turn without triggering extra requests. The separate role drafting action can still run before a member exists.
- **Add files** includes selected project paths in a message. The client can inspect the files with its tools. The picker excludes hidden paths, symlinks and paths outside the project. Clients follow their usual permissions when they work in the project.
- The [browser tests](../../../tests/team.browser.mjs) cover the demo and an isolated production process with local test clients. The [role tests](../../../tests/team.test.mjs) cover saved profiles, separate notes, role defaults and outfits. These checks do not measure model quality. The [first trial with a signed-in client](#first-trial-with-a-signed-in-client) does.
- The technical comparisons below describe the original experiments. Figures from the current search implementation are listed separately in [How a note is found](#how-a-note-is-found).

## Try it

| Open | Then |
| --- | --- |
| [No team yet](team-ui-mock.html#empty) | Choose a ready team, such as **Small app** or **Film**. |
| [Add a member](team-ui-mock.html#add) | Choose one of 24 roles, describe who you need, or take over [the team of another project](team-ui-mock.html#others) or [an agent file](team-ui-mock.html#files) of a client. |
| [One member](team-ui-mock.html#member) | Change something, then **Back to the default**. In Memory, click **Lock upload-file** or **Make it a rule**. |
| [Its rights](team-ui-mock.html#rights) | Switch between **Look only**, **Ask first** and **All tools**, and lock a single tool. |
| [Only its own servers](team-ui-mock.html#own) | **Add server** also offers the servers of the project, one by one. |
| [Its memory](team-ui-mock.html#memory) | **Share** a note with everybody, make a rule of it, or switch to **Only own**. |
| [What it is told](team-ui-mock.html#told) | The whole text for each client, word for word. |
| [Tasks](team-ui-mock.html#owner) | The page as it is. The list of owners has one more part: **Team**. |
| [Sessions](team-ui-mock.html#sessions) | The page as it is. A session of a member shows its figure instead of the mark of the client. |
| [New session](team-ui-mock.html#run) | The dialog as it is, with one more field: **Who**. |
| [Assign 4 open tasks](team-ui-mock.html#assign) | One click, one rule. Change single rows only if you want to. |
| [Ask everyone](team-ui-mock.html#ask) | Wait for the answers, then **Sum up**, **Let them discuss** and **Make 3 tasks of it**. |
| [The wardrobe](team-ui-mock.html#wardrobe) | Choose a character and each piece, or **Surprise me**. |
| [Project icon](team-ui-mock.html#icon) | Choose the fox. Everybody who looks like the project becomes a fox in the same clothes. |
| [Team of 40](team-ui-mock.html#forty) | The cards get smaller, and a search field appears. The project has 100 skills and 20 servers there. |

## What a member is

A member is a role in the project. It is not a client, and it is not a session. One member can have several sessions, and it stays the same when you change its client.

![The panel of one member. At the left its instructions, the rules for every task and a line for each part. At the right its MCP servers, with the rights for each tool](member-panel.png)

### It starts with defaults

A role brings everything that is needed for the first task. You can change each part, and **Back to the default** is always there.

| Default | Example: Tester | Example: Reviewer |
| --- | --- | --- |
| System prompt | *Try what people really do: slow networks, long names, only the keyboard.* | *Read the whole change before you comment.* |
| Always, up to five short rules | *A test that you could not run is not a passed test.* | *Do not repair it yourself.* |
| Own skills | `repeat-a-bug`, `try-like-a-person` | `review-by-weight`, `read-like-a-stranger` |
| Own MCP servers | `phone-screen` | `change-history` |
| MCP right | Ask first | Ask first |
| Memory | The notes of the project, and its own | The same |

A new version of the app never changes a member that you already have. If a role gets better defaults, they only count for new members.

### With what the project has, or without

Skills and MCP servers have the same switch, **From the project**. Memory has [four modes](#memory) instead, because reading and writing are two questions there:

| | On | Off |
| --- | --- | --- |
| What it has | Everything of the project, and its own | Only its own |
| What the project gets later | Comes by itself | Does not come |
| Single things of the project | Can be switched off one by one | Can be added one by one |
| Good for | Most members. This is the default | A guard, or somebody for one narrow job |

What a member has of its own is only for this member. The project and the others do not get it. **Add a skill** and **Add a server** offer what is in the project, on this computer or brought by other roles. The rest is in Discover. How memory works is [further down](#memory).

### What it may do with MCP servers

New members start with **Ask first**. They can use permitted read tools freely. Each tool call that could change something needs your approval. You can change the default for a member, override it for one server or lock an individual tool. A role preset cannot grant broader access on its own.

| Right | Tools that only read | Tools that change something |
| --- | --- | --- |
| **Look only** | Yes | Locked |
| **Ask first** | Yes | You are asked each time |
| **All tools** | Yes | Yes |

- **A lock is not a request to the model.** Fledgent refuses the call, whatever the model wants. It counts at once, also in sessions that are open.
- A tool that you locked stays locked when you change the right.
- A server can mark a tool as read-only (`readOnlyHint`). This is a hint, not proof. Treat missing or unknown information as a possible change. Project restrictions and client approvals still apply.

### What everybody shares

The instructions and rules of the project, its files and tasks, the limits of your plan and the color. **No switch turns off the instructions of the project.** They hold facts such as *Use npm*, and a member that does not know them makes mistakes. If a role should differ, it says so in its own system prompt, and that counts more.

- **Any client** takes the client that the project uses. No client is the fixed first choice.
- Each member knows who else is on the team and what they do. This is one line of text.
- A session without a member stays possible. It works as it does today.

### Ways to add one

| Way | Questions to a model |
| --- | --- |
| One of 24 roles, with all defaults and a uniform | None |
| One of six ready teams. It adds only who is missing | None |
| The team of another project: name, look, system prompt, skills and rights. Notes and tasks stay there | None |
| From the agent files of your clients. The files stay as they are | None |
| **Say who you need** in one sentence. A model writes the system prompt | 1 |
| Somebody new, without a role | None |

What comes from another project is a copy. A later change in one project does not touch the other.

## How strong each text is

A text can only ask. How much a model follows it depends on **where it stands** and **how it is written**. So each kind of text gets its own strength:

| Strength | What | Example |
| --- | --- | --- |
| **Knows** | Notes in memory. Information, never an order | *The release was moved to Monday.* |
| **Follows** | System prompt of the role, instructions of the project | *Read the whole change before you comment.* |
| **Must** | **Always**: up to five short rules, at the top of the text | *Do not repair it yourself.* |
| **Cannot** | A right. Fledgent refuses the call | *`upload-file` is locked* |

**What must never happen belongs in the last row.** A sentence can be overlooked, a lock cannot.

![The text for one member: Always on top, then the role, the project, the team, skills, servers and memory](team-told.png)

### What counts more

The same order stands in the text, so the model knows it too:

1. **What you say now.** You can lift a rule for one task. A lock stays until you change it.
2. **Always**, first of the project, then of the member.
3. **The role.** It is more exact than the project.
4. **The instructions of the project.**
5. **Notes.** If a note and an instruction differ, the instruction counts.

### A correction can become stronger

When you correct a member, it keeps a note. In its panel, the menu of a note can make it count more:

- **Make it a rule** adds it to the rules for every task.
- **Lock a tool** is for a note about a tool. *Never upload a file to a real site* then is a lock and no longer a request.

Both can be undone. Promotion to a rule requires your action. Automatically promoting repeated corrections remains a proposal.

### Where each client puts the text

I started the real clients with a small stand-in for the model on this computer and read what they send. No model was asked.

| Client | Text of Fledgent | `AGENTS.md`, `CLAUDE.md` | After a change, in a continued session |
| --- | --- | --- | --- |
| Codex 0.180 | Message of the **developer**, before the file | Message of the **user**, weaker | **The old text stays** |
| Claude Code 2.1.358 | At the end of the **system prompt** | Message of the **user**, weaker | **The old text stays.** With `--system-prompt-snapshot off` the new one counts |
| OpenCode 2.6.7 | **System prompt** of an agent, at the beginning | In the same system prompt, at the end | The new text counts |

The makers say the same: *"CLAUDE.md content is delivered as a user message after the system prompt"* and *"there's no guarantee of strict compliance"* ([Claude Code](https://code.claude.com/docs/en/memory)).

So **a member belongs in the system prompt and never in `AGENTS.md`**. Fledgent already uses this place for the instructions of the project. Four things follow:

- **Add, never replace.** The own system prompt of a client explains its tools and its safety rules. Codex and Claude Code keep it.
- **OpenCode** receives a session-specific file through `instructions`. This keeps the client’s own prompt and avoids writing over a project file.
- **Codex** receives `developer_instructions` in an interactive session. For one-off questions the read-only adapter includes the profile in the question.
- **A new text counts from the next session.** While a session of the member is open, the panel says **Saved for new sessions**. Rights do not have this problem.

### First trial with a signed-in client

24 questions to Claude Code with Opus 5.6 on December 31, 2026: three questions about a made-up project with 28 faults, for a member with nothing, with a role, with rules in *Always* and with both, each twice. [The eval](../../../evals/README.md#team) has the numbers and every answer.

- **Rules in *Always* were kept: 12 of 12.** Without them it was 0 of 12.
- **A role did not find more:** 54 of 56 faults, and 55 without one. Nearly everything was found by all, so the questions were too easy to show a difference. Harder ones have to follow before anybody says that a role gives better answers.
- **The first line had the right form in 24 of 24 answers,** so the votes can be counted.
- **No question changed a file,** and no answer claimed that it had.
- About 1,400 characters of each question explain Freehand and how to save notes. Nobody can use either without tools. Leaving them out would make each question smaller.

### Not measured yet

The trial says nothing about sessions with tools, other clients, and how a rule holds late in a long session or in `AGENTS.md`. The full comparison would show that.

- Ten small tasks with a rule that can be counted, such as *Do not change files* or *End with a line that starts with Checked*.
- Four variants: the rule in `AGENTS.md`, in the system prompt, in *Always* on top, and in *Always* on top and once more at the end.
- Each one in a new session and late in a long one, in each client.

With one try each, this is 240 runs. It costs a part of your plan, so I have not started it.

## Memory

**Each member has one of four modes, and writes to one place at most.** The user asked for this on 2027-01-02.

| Mode | Own notes | Notes of the project |
| --- | --- | --- |
| **Off** | – | – |
| **Private** | Read and write | – |
| **Private, reads project** (default) | Read and write | Only read |
| **Project** | – | Read and write |

Before that, a member with access to the project could write to both places and had to decide each time, and nobody could turn off its own notes. Now the user decides that once. There is no mode that writes to both. Own notes stay when the mode changes, and are only not used in **Off** and **Project**.

![The memory of one member: two own notes with the buttons Lock, Make it a rule and Share, and below them the notes of the project](team-memory.png)

| | Notes of the project | Own notes |
| --- | --- | --- |
| Who reads them | Every client, and members with **Project** or **Private, reads project** | Only this member |
| What is in them | Facts about the project and about you: *npm, never yarn* | How this member should work: *Leave out remarks about line length* |
| Who writes them | You, every client, and members with **Project** | You and this member |
| Implementation | [Shared memory](../../plans/CLIENT-SYNC.md#4-shared-memory) | Markdown grouped by stable member ID |

- What a member with **Project** learns, everybody who reads the project knows in their next session.
- **Private** is for somebody who should look without knowing the story, such as a second reviewer.
- Only your click on **Share with the project** moves a member’s own note into project memory. **Undo** returns it to the member. A session that already received the text keeps it.
- You see all notes on the page Memory, as today. A note of a member shows its figure there, and in the tab of the project you can filter and group by member. Members do not read each other's own notes.
- **Optimize** keeps identical notes from different members separate. Matching text, repeated corrections and automatic learning never make an own note public to the team.
- When a member leaves, its notes stay on the page Memory until you delete them.

Own notes are Markdown files in `~/.fledgent/memory/projects/<id>/members/<member>/`. Each folder has a `MEMORY.md` with a line for each note, as Claude Code writes it, and notes link to each other with `[[name]]`. Exclude `members/` from the shared scanner before saving the first own note. Use the member ID when listing, reading, searching, editing and deduplicating notes. A session gets its own notes first, then relevant project notes if enabled, within 4,800 characters. A member writes with the tool `memory` of Fledgent, which needs no approval and only does what the mode allows.

For member sessions, Claude Code keeps the own notes with its automatic memory, in the folder of the member, which Fledgent names at launch. Fledgent disables the automatic memory of Codex, and that of Claude Code where the user wants none, so a client cannot copy an own note into project memory. This leaves the user’s saved client settings unchanged. OpenCode has no separate automatic memory. With one of the two optimizations on, the member gets the eligible notes at launch and the tool `memory` to work with them. With both off, Fledgent adds nothing to a session, and the panel says what that means for the memory. Ordinary sessions keep their current behavior. The launch settings and memory commands have local tests. A signed-in Claude Code wrote an own note by itself after a correction, and followed it in its next session ([the trial](../../../.tasks/t-036.md#trial-with-a-signed-in-client)). That was one time. How often it does, and what Codex and OpenCode do, is not known.

**What went wrong at first.** On 2027-01-02, after 15 sessions with three members, none of them had an own note. There were three reasons, and all are repaired:

1. Only the app that had started a session knew its member. After a restart of the app, `freehand memory own add` was refused. In 5 of 13 sessions with Claude Code, `freehand` was refused with the message that comes then, and one note got lost. Now [the database knows it](../../ENGINES.md).
2. The instructions said how to write an own note, and not when. Now they say it, and name what belongs to the project instead.
3. What a member wrote for everybody landed in a second folder, because `freehand` took the switch for the notes of Claude Code for the wish of the user. Now it is where the other notes are.

### How a note is found

The Memory page and `freehand memory find` use [SQLite FTS5](../../../engines/memory/src/search.rs) over the Markdown notes. The app checks who owns each note when it searches. The same member can change clients without losing notes.

- **On the page,** notes with all words come first. When there are only a few, others with some of the words follow under **Close matches**.
- **A session** gets at most 12 lines. Notes that only share a common word with the question are left out.
- **SQLite alone does not find everything** that the search before it found: a part of a word (*boarding* in *onboarding*), and words in languages without spaces, such as Japanese, Chinese and Thai. It also takes *deploy* and *deployment* for two words. All of that is added.

**Current evaluation.** With search words and 648 made-up notes, the expected note was among the first three results for 30 of 30 easy queries in a session and 29 on the page, for 34 and 35 of 46 difficult human queries, and for 45 of 46 difficult agent queries in both. Eight of 12 queries without a correct answer still returned a partial match, so a session is told to read a note before it relies on it. All numbers are in [evals](../../../evals/README.md#memory-search).

The original search experiments compared three changes.

1. **Any word counts.** The best match comes first, and *releases* also finds *release*. SQLite can do this by itself (FTS5).
2. **A note has search words.** Who writes a note adds a few other words for it, in English and in your language. They stand in the head of the note, where you can read and change them:

   ```yaml
   description: The app never plays a sound
   search: mute, audio, beep, silent, âm thanh, tắt tiếng
   ```

3. **One sentence tells every session how to search:** with several words, with other words for the same thing, and in both languages.

The original comparison counted how often the right note was among the first three.

| | Original search | Any word | **With search words** | By meaning (vectors) | Search words and vectors |
| --- | ---: | ---: | ---: | ---: | ---: |
| **77 real notes**, 40 questions as a person types them | 1 | 14 | **31** | 29 | 35 |
| **77 real notes**, 40 questions as an agent searches | 0 | 36 | **40** | 39 | 40 |
| 48 notes, 46 hard questions as a person types them | 0 | 15 | **45** | 41 | 45 |
| 648 notes, 46 hard questions as a person types them | 0 | 14 | **36** | 30 | 40 |
| 648 notes, 46 hard questions as an agent searches | 0 | 39 | **43** | 36 | 45 |

*Hard* means other words than in the note, or the other language. An agent sees the first twelve results. With the real notes and search words, the right one was among them 38 times for a person and 40 times for an agent. The last two columns show the best of all models and ways to mix that I tried.

- **New notes** get their search words from the agent that writes them. The words make a note about 200 characters longer. The list at the start does not get longer. You can change them on the page Memory, and they stay when a note is changed, moved or put together with another one.
- **Notes that are there already** get them from **Optimize memories**. One question was enough for 77 notes.
- **The line survives changes.** Two models brought six made-up notes up to date and knew nothing about the line. It was still there in all of them, some got a new word, and both models gave their new note such a line as well.

*I wrote the questions and the made-up notes. A small model wrote the search words without seeing the questions, and the searches of the agent without seeing the notes. With the real notes it knew the titles, as every session does. Take the numbers as a direction. Codex and OpenCode did not write any notes in this trial.*

### Are vectors needed?

**Not now.** A vector is a row of numbers that stands for the meaning of a text. A small model on your own computer can make it, without a key. It finds *mute audio* for a note that says *The app never plays a sound*. Search words do the same, and they alone found more than vectors alone in every row above. Both together find a little more when a person types, and hardly more when an agent searches. A model costs a lot for that:

| | Search words | A small model for vectors |
| --- | --- | --- |
| To download | Nothing | About 150 to 190 MB |
| Memory while it works | 2 MB | 175 to 225 MB more, for a moment up to 430 MB |
| First search | 9 to 20 ms | 1 to 1.6 seconds, later a few milliseconds |
| Nothing fits the question | Shows nothing in 5 of 12 cases | Always shows something |
| Can you see why a note was found? | Yes, the words are in it | No |

So vectors can come later, as a switch for people who search a lot themselves. **The storage is [ready for them](#ready-for-vectors).**

*Tried were [Granite 97M](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2), [Bekko](https://huggingface.co/hotchpotch/bekko-embedding-v1-a8m), [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) and [potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M). The numbers for download and memory are those of the best two, Granite and Bekko. They ran in Python and not yet in Rust. Larger models were not tried.*

### Is there a library for this?

You named [engram](https://github.com/Gentleman-Programming/engram). It is a good choice of technology: one program, one SQLite file, no key, MIT, about 8,800 stars. With 48 made-up notes and 36 searches, engram 3.9.0 had the right note among the first three 31 times, our search of today 13 times, and SQLite FTS5 34 times.

**My suggestion: take the technology of engram, and not the program.**

| Question | engram | Markdown files with SQLite FTS5 |
| --- | --- | --- |
| Can a note belong to one member? | No. It knows project, personal and global | Yes |
| Does it know the notes of Claude Code? | No. There would be two memories that drift apart | Yes, it reads the same files |
| Can you read and change notes without the app? | In its own window, or as an export | Yes, in any editor |
| What is added? | A program of 24 MB and up to 27 tools for the model | One table that can be deleted at any time |
| Is it new for us? | Yes | No. Eight of our programs already use SQLite through [rusqlite](https://github.com/rusqlite/rusqlite) |

Others that I looked at but did not try:

| Library | Why not now |
| --- | --- |
| [claude-mem](https://github.com/thedotmack/claude-mem), about 125,000 stars, Apache-2.0 | Needs Node and a program that always runs |
| [agentmemory](https://github.com/rohitg00/agentmemory), about 31,000 stars, Apache-2.0 | It knows an owner for each agent, but needs Node and a server of its own, up to 54 tools |
| [memsearch](https://github.com/zilliztech/memsearch), about 3,100 stars, MIT | Markdown is the truth there too, and it finds notes by meaning. But it needs Python and a model of about 558 MB |
| [Basic Memory](https://github.com/basicmachines-co/basic-memory), about 5,200 stars | AGPL-3.0 would apply to all of Fledgent. It is already in Discover for everybody who wants it |

*Stars, licenses and versions from December 31, 2026.*

## Tasks

![The page Tasks as it is, with members as owners and the part Team in the list of owners](team-tasks.png)

Keep the current Tasks page, including its custom columns and multiple owners. Add members to the owner picker alongside you and your clients. The existing task format supports their names.

```yaml
x-fledgent-assignees: [You, Rivet]
```

- **Assigning never starts anything.** Select **Run** to start. Preselect the first assigned member under **Who**. If there is no member, keep the existing client selection. Running a task leaves its owners unchanged.
- **When a member leaves**, unassign only that member from open tasks. Leave a task unassigned if it has no other owner. Keep its column, history and other owners. Do not ask for a replacement.
- **Many tasks at once** is a button on the page Team, not on Tasks. The kind of work decides who fits, or everybody gets the same number. No model is asked. If nobody has the role, the row says so.
- **One task for one member** is also possible from the panel of the member, with **Give a task**.

The mock shows the page as it was planned, with one owner for each task. The app also has columns of your own and *No status*.

## Ask everyone

Open **Team → Chats** and choose the recipients. Each member uses one interactive project terminal for the life of that chat. The first message starts the client in the project folder with the member’s profile. A follow-up goes into that same terminal when it is ready.

- **Everyone** lets each recipient contribute or pass. Each typing indicator belongs to a single member. Replies appear as they arrive.
- **@Lens** directs the current message to Lens. The room stays shared. Other members get the recent messages they missed on their next turn. Replies alone never start another model call.
- **Session** opens the live terminal for approvals, tool activity and direct interaction. **Stop** interrupts the current turn. Deleting the conversation closes its terminals and preserves project edits.
- **Sum up** asks a member to summarize the conversation. **Let them discuss** gives participants another turn. The count shows recipients. A member can use several calls to complete a task, and a pass can still use tokens.

The client can use the same tools as a normal project session, including file edits and shell commands when permitted. The app keeps tool calls and their raw output in the session. The shared chat receives the member’s conversational text. Earlier one-off answers still open in their original viewer.

## The look

![36 members in three project colors. They are the characters of the app with hats, clothes and things](team-looks.png)

**A member is one of the characters you know from the project icon.** The same small creature with the same pixels, light and eyes, in the color of the project. Hats, clothes and things are put on it.

- **Without clothes it is exactly the project icon.** With clothes it gets a longer belly, so that there is room for them. Each piece is cut to the outline of the character.
- **New members use the project character with different outfits.** When the project character changes, members following the project keep their outfits. You can choose a different character for one member or turn on *Mixed characters* for the team.

### 24 new characters

![The 24 characters of today and 24 new ones](team-characters.png)

The app has 24 characters. There are 24 more now, drawn in the same way: mouse, koala, pig, lion, tiger, raccoon, hedgehog, monkey, cow, sheep, elephant, unicorn, deer, duck, turtle, strawberry, jellyfish, fish, dragon, axolotl, alien, cactus, flame and moon. They have the same fields as the ones in [AgentSprite.tsx](../../../apps/ui/src/components/AgentSprite.tsx), so they could become project icons as well.

### Pieces

| Layer | Pieces |
| --- | ---: |
| Hats | 43 |
| Things to hold, in the right or left hand | 40 |
| Clothes | 33 |
| Glasses | 15 |
| Faces, such as beards and masks | 14 |
| Around the neck | 14 |
| On the back | 12 |
| **All pieces** | **171** |

There are also 16 colors for hat, clothes and details, and six kinds of eyes. On paper this gives about 139 quadrillion combinations in one color. Many of them look alike, so these rules matter more than the number:

- **Two members with the same character** never have the same hat, glasses and face in the same color. At most two of these may be the same: hat, clothes, glasses, main color.
- **Two members with different characters** can share more, but never all four.
- **Surprise me** and **Duplicate** follow both rules, and take no color that is close to the color of the project. If you choose the pieces yourself, you only see a hint: *Looks almost like Rivet*.
- Each role has a uniform. You can always go back to it.

![The wardrobe with a large preview, ten kinds of choices and three rows of colors](team-wardrobe.png)

| Size | What you see |
| --- | --- |
| 56 px and more | Everything, also what is held |
| Small, from 20 px | Closer, with a shorter belly and without what is held |

**Movement says something.** Who works, types. Who waits for you, tilts the head. Who is free, only blinks. With reduced motion everything stands still.

The app already has seven hats and six faces for the [project icon](../../../packages/contracts/index.ts). They stay. A member wears its own hat instead of the one of the project.

## Where everything is kept

**What you set up is in SQL. What is written at work is in files.** It is the same for one project and for a hundred:

| What | Where | Why there |
| --- | --- | --- |
| **Members**: name, look, system prompt, skills, rights | A table in `~/.fledgent/agents.db`, where your projects are already | Quick for one project and for all of them. It is not in the project, so nobody can unlock a tool by changing a file there |
| **Questions to the team** and their answers | A table in the same database | Claude Code deletes old sessions after 30 days, unless you change that. The answers stay until you delete the question |
| **Notes** | Markdown files, as today | Many can write at once. Every client and every editor can read them |
| **Tasks** | Markdown files, as today | The same |
| **What finds a note quickly** | One small SQLite file for each project | It is only a copy. You can delete it at any time, and it is made again |

Conversations stay where they are, in the logs of the clients. No server and no other database is needed, and nothing has to be installed.

### The team is in SQL

I tried three ways, with 100 projects and 100 members in each:

| | **Table in `agents.db`** | One JSON file for each project | One Markdown file for each member, in the project |
| --- | ---: | ---: | ---: |
| Open one team | **0.9 ms** | 5.5 ms | 114 ms |
| Number of members, for the list of projects | **0.5 ms** | 76 ms | 8 ms |
| Names and figures for 40 sessions of different projects | **0.35 ms** | Not tried | 659 ms |
| Save one change | **1 ms** | 3.5 ms | Not tried |
| Many programs save at the same moment | **30: nothing lost** | 20: 19 changes lost | Not tried |
| On the disk | **10.6 MB** | 9.3 MB in 100 files | 9.1 MB in 10,000 files |

*The JSON file was read, changed and written back without a lock.*

- **SQL can also answer questions about all projects**, such as *Who may use the server browser?* This took 24 ms for all 10,000 members.
- **It has one limit: only one program writes at a time.** With 100 at the same moment, a third of the changes failed after 5 seconds. So only the window changes members. What many agents write at the same time stays a file.
- **Rights do not belong in the project.** An agent works there and could change its own. A project from somebody else could also bring a member that may do everything.
- **It does not become a part of `Policy`**, where the rules of a project are, although that looks natural. `Policy` is read with every list of the projects, and 100 teams of 100 would add 8.9 MB to it.
- **A team for others** can come later: a file that you save on purpose and share with Git. It has everything but the rights. Everybody gives those on their own computer.

The table is new in [store.rs](../../../engines/app/src/store.rs), with one row for each member. One row looks like this:

```json
{
  "id": "m-7f3a",
  "name": "Fizz",
  "role": "Tester",
  "prompt": "Try what people really do: slow networks, long names, only the keyboard. …",
  "always": ["A test that you could not run is not a passed test."],
  "skills": { "project": true, "own": ["repeat-a-bug", "try-like-a-person"], "off": [] },
  "servers": {
    "project": true, "own": ["phone-screen"], "off": [],
    "right": "ask",
    "rights": {},
    "tools": { "browser": { "upload-file": false } }
  },
  "memory": { "mode": "reads" },
  "client": "codex",
  "defaults": "tester@1",
  "look": {
    "hat": "curls", "glasses": "goggles", "outfit": "lab", "right": "flask",
    "top": "#a56be0", "main": "#a56be0", "detail": "#f2894b"
  }
}
```

- `project: false` means that **From the project** is off. A missing `client` means *any*. A missing `character` in the look means the one of the project.
- `defaults` names the role and its version, for **Back to the default**.
- Own skills are saved in the data of Fledgent and not in the project, or every client would find them for everybody.
- Own notes are not in here. They are files in the [memory](#memory).
- Task files keep readable names. Match names without regard to case and reserve *You*, *Unassigned* and all client IDs and display names. On rename, update the member’s name on open tasks. Retain the stable member ID and original display name for sessions and results.
- Removing a member keeps their sessions and results. Unassign only that member on open tasks. **Undo** restores their membership and previous assignments without overwriting later edits.
- Nothing is written to `CLAUDE.md`, `AGENTS.md` or the agent files of a client.

### One small index for each project

**SQLite is easy to look after here, because the index holds nothing of its own.** The notes are Markdown files, and the index only finds them quickly. It needs no backup and no conversion after an update.

**Each project has one index, and a member does not get its own.** The index is `~/.fledgent/memory/projects/<id>/index.db`. It has the notes of the project and of all members, and a search only answers with those that the asking member may read. I tried all three ways with 100 projects, 100 members in each, and 120,000 notes:

| | Files | On the disk | One search |
| --- | ---: | ---: | --- |
| One index for everything | 1 | 46 MB | 102 ms, at most 309 ms. Words of other projects change the order. |
| **One for each project** | **100** | **48 MB** | **1.2 ms, at most 2.5 ms** |
| One for each member | 10,100 | 284 MB | Two searches, and their order cannot be compared |

A search in all 100 projects at the same time, as the page Memory needs it, took 111 ms. Four rules keep it simple:

1. **A note is a file first.** The index catches up when nobody else is writing. When 100 programs wrote straight into the index at the same moment, 27 of them failed. With the file first, no note was lost, and the slowest was done after 0.45 seconds.
2. **A search never waits.** With the start of its program it takes 9 to 20 ms and 2 MB of memory.
3. **A broken or old index is made again.** With 1,200 notes that took 69 ms. The very first time can take about a second, because the virus scanner looks at each file.
4. **It is made when somebody first searches.** A project without notes has none, and looking at a folder makes none. What belongs to no project has its index only in memory. A note that you delete in Fledgent leaves the index at once.

This keeps notes in order and is not a lock. Every program on your computer can read the files, as with all notes today.

### Ready for vectors

**Yes. The index of a project gets one more table, and nothing else changes.** Each note has one vector there: 384 numbers of one byte each.

```sql
CREATE TABLE notes(id INTEGER PRIMARY KEY, file TEXT UNIQUE, stamp TEXT);
CREATE VIRTUAL TABLE words USING fts5(title, search, text, tokenize = 'porter unicode61');
-- Only if vectors come one day:
CREATE TABLE meaning(note INTEGER PRIMARY KEY, model TEXT, numbers BLOB);
```

I tried three ways to keep and compare them:

| One search | **A plain table, compared in Rust** | [sqlite-vec](https://github.com/asg017/sqlite-vec) 0.1.9 | [vec1](https://sqlite.org/vec1) 0.8 |
| --- | ---: | ---: | ---: |
| 1,200 notes, a large project | **0.4 ms** | 1.8 ms | 3.3 ms |
| 10,000 notes | **8 ms** | 10 ms | 36 ms |
| 120,000 notes | **75 ms** | 115 ms | 330 ms |
| All 100 projects at the same time | **58 ms** | 93 ms | 206 ms |
| On the disk, more for all 100 projects | **47 MB** | 86 MB | 181 MB |
| A deleted note is really gone from the file | **Yes** | Yes | No |
| State | Our own few lines | *"pre-v1, so expect breaking changes"* | Version 0.8 by the makers of SQLite. *"More and better testing"* is on their list |

**So the plain table is the best one**, and Fledgent needs no vector database for it. If another model is better one day, all vectors are made again from the notes. Nothing has to be converted.

I looked at [LanceDB](https://github.com/lancedb/lancedb) 0.42.1 too (Apache-2.0), but did not try it. It would add about 540 packages, and my whole trial program has 37. It is made for much larger amounts.

*Measured on December 31, 2026, on one fast computer with Windows, with made-up members, notes and vectors. macOS and Linux were not tried.*

## How each client gets it

All three clients have agent files of their own. They differ too much to write one team into all of them:

| Client | Own agent files | What is different |
| --- | --- | --- |
| Claude Code | [`.claude/agents/*.md`](https://code.claude.com/docs/en/sub-agents) with `tools`, `skills`, `mcpServers`, `model` and more | `skills` loads skills early but does not limit them. `mcpServers` adds to the servers that are there. Its text replaces the system prompt. |
| Codex | [`.codex/agents/*.toml`](https://learn.chatgpt.com/docs/agent-configuration/subagents) with `developer_instructions`, `model`, `skills.config` | Servers and sandbox come from the parent session. *I saw only a part of this page, so this row is less certain.* |
| OpenCode | [`.opencode/agents/*.md`](https://opencode.ai/v2/docs/agents/) with `permissions`, `model`, `system` | Its text replaces the system prompt. |

So **Fledgent puts the member together when a session starts**, as it already does for the instructions of the project. Each client can do every part, but in its own way:

| Part | Codex | Claude Code | OpenCode |
| --- | --- | --- | --- |
| System prompt | `developer_instructions` | `--append-system-prompt` | `instructions` with one small file |
| Hide a skill | `skills.config` with `enabled` | `Skill(name)` in the deny rules | `skill` with `deny` |
| Only its own servers | `mcp_servers.<id>.enabled` | `--strict-mcp-config` with `--mcp-config` | `<server>_*` with `deny` |
| Lock a tool | `disabled_tools` | `mcp__server__tool` in the deny rules | `<server>_<tool>` with `deny` |
| Ask before a tool | `approval_mode = "prompt"` | `mcp__server__tool` in the ask rules | `<server>_<tool>` with `ask` |

*From the documents of the three clients, read on 2026-12-31. Only the first row was tried.*

With Freehand, check the current member rights when listing servers, showing tools and calling them. [calls.rs](../../../engines/app/src/clients/calls.rs) already checks enabled and disabled tools. Apply member restrictions in addition to those checks. Preserve the read-only hint in the [tool outline](../../../engines/freehand/router.py). A missing answer to an approval request means the call is refused.

Claude Code also has [agent teams](https://code.claude.com/docs/en/agent-teams): several sessions that send messages to each other. They are experimental, off at first, work in one client only, and use clearly more tokens according to their own page. A Fledgent team is something else. Its members can use different clients, they stay when a session ends, and you lead them. Both can be used together.

### Limits

- **Without Freehand** the rows above have to be built and tested for each client. Until then, a member has only its system prompt there, and the page has to say this.
- **A lock closes the way through Fledgent.** A member with a shell could look for another one, such as the web address of the same service. The keys stay in the vault.
- **Ask first** prompts for changes and unclassified calls through Freehand. A denial or an expired request prevents the call.
- **Skills are a choice, not a lock.** A member is not told about other skills, but it can still open their files.
- **Fewer servers do not save tokens** in a way worth mentioning: with Freehand a server costs only its name at the start. The reason to choose is focus and permission.
- **Role presets** include editable skills and select relevant servers already enabled for the project. They install nothing. The usefulness of individual procedures with signed-in clients still needs evaluation.

## Where this fits in the code

From local `main` at `5613770`.

| Part | Change |
| --- | --- |
| [store.rs](../../../engines/app/src/store.rs), [contracts](../../../packages/contracts/team.ts) | The roster, revisions, question history and session bindings live with the project in SQLite. |
| [start.rs](../../../engines/app/src/clients/start.rs) | `Going` gets the member. `plan()` filters the servers. |
| [profile.rs](../../../engines/app/src/clients/profile.rs) | `guide()` gets the member, and the rules of the project move from the end to the top |
| [opencode.rs](../../../engines/app/src/clients/opencode.rs), [codex.rs](../../../engines/app/src/clients/codex.rs) | OpenCode keeps its own prompt. Interactive Codex sessions receive `developer_instructions`. |
| [calls.rs](../../../engines/app/src/clients/calls.rs), [broker.rs](../../../engines/app/src/clients/broker.rs) | A session is bound to its project, client and member even without vault keys. Freehand checks permissions on each call. |
| [engines/memory](../../../engines/memory/src/known.rs) | The search: any word counts, and search words in the head of a note. It must write *đ* as *d* in the index and in the question, as it does today. Notes with an owner, own notes first in the list, and [one index for each project](#one-small-index-for-each-project) |
| [memory.rs](../../../engines/app/src/command/memory.rs), [profile.rs](../../../engines/app/src/clients/profile.rs) | `freehand memory add` takes search words. One sentence at the start tells how to search |
| [StartAgent.tsx](../../../apps/ui/src/features/terminals/StartAgent.tsx) | One field, [**Who**](team-ui-mock.html#run) above the client |
| [figure.ts](../../../apps/ui/src/features/team/figure.ts) | The wardrobe fits 48 characters, including the existing project characters. |
| [tabs.ts](../../../apps/ui/src/app/tabs.ts), [AgentTabs.tsx](../../../apps/ui/src/app/AgentTabs.tsx) | Show Overview, Running and Sessions. Put the other available pages under **More**. |

The start text has a limit of about 24,000 characters. The text of a member counts too. The mock allows 4,000 for the system prompt and five rules of 160.

### What changes on other pages

Keep the same compact navigation in projects with and without a team.

| Place | Change |
| --- | --- |
| Header | Keep **Overview**, **Running** and **Sessions** visible in that order. Group the remaining pages under **More**, including Team and Tasks. Keep the active destination visible in the menu and support keyboard navigation. |
| Tasks | A member can be one of the owners. Its figure stands where the mark of the client is. |
| Sessions | The figure of the member stands in front of its session. The list of all projects already has a figure in this place. The line below the title names the member before the client. |
| New session | One field, **Who**. *No role* is the normal case and works as today. |
| Memory | Show the owner of each member note. Only the user can share it. |
| Running | Show pending approvals and queued questions. |

![The page Sessions as it is, with the figures of the members in front of their sessions](team-sessions.png)

In the mock, Sessions, New session, the header and the side bar are taken out of the app itself, with its sample data. Tasks comes from its [own mock](../tasks/tasks-ui-mock.html), and the app has a newer version of that page.

A chat member appears in Sessions when their terminal starts. It stays available for the next message after the client becomes idle.

Two members can change the same file at the same time. Running [already warns about this](../../../packages/contracts/live.ts). Separate worktrees could come later.

## With many

| | Up to 12 | More |
| --- | --- | --- |
| Members | Large cards | Small cards and a search field |
| Assign | One click for all | The same |
| Skills, servers and notes | A list | A search field from 13 on. Tried with 100 skills, 20 servers and 140 notes |
| Ask everyone | Show the recipient count | Show recipients and any skipped members |

In the mock, drawing the whole page took 9 to 22 ms with 6 members, 15 to 23 ms with 40 and 29 to 42 ms with 100 (four runs, median of nine each, one computer, Chrome without a window). While other programs used most of the same computer, it took up to 28, 39 and 74 ms. A small figure has about 20 elements. Among 100 random members, no two looked alike by the rules above. The app needs its own measurement.

### 100 projects with 100 members each

**It works, and members who do nothing cost nothing.** No program runs for them. Two pages of the app were too slow for so many projects, also without a team. Both are repaired since December 31, 2026. The real limit is how many members work at the same time.

| | Measured | Good enough? |
| --- | --- | --- |
| Find a note | 1.2 ms, with the start of the program 9 to 20 ms | Yes |
| Index of one project | 0.5 MB on the disk, 2 MB of memory during a search | Yes |
| One team of 100 | 91 KB. It is read in 0.9 ms, and only when its project is open | Yes, with a [table of its own](#the-team-is-in-sql) |
| List of 100 projects | 47 to 92 ms and 2.2 MB. When nothing has changed, about 1 ms | Yes |
| Background program | 23 MB, and 7 MB with 12 projects | Yes |
| Page Projects | 3.9 % of one processor core while it is visible. Before the repair it was 52 to 99 % | Yes, since only the figures move that can be seen |
| Page Memory, with 112,000 memories | The page is there after 4 seconds, and after 8 the very first time. It needs 280 to 400 MB, and 38 MB after 2 minutes without a click. Before the repair it was 12 to 22 seconds and 400 to 530 MB | Yes. With 16,000 memories it is there after 1.1 seconds, with 59 to 82 MB |
| **Members at work** | **230 to 260 MB for each running client** | **Only with a limit.** 100 at once would need about 25 GB |

- Up to three members work at once. Each member handles messages in the order received.
- Update the recipient count when the selection or client availability changes.
- The page Team gets the repair of the page Projects without any work: figures out of view stand still by themselves, in [calm.ts](../../../apps/ui/src/lib/calm.ts).
- The page Memory now keeps a copy of the texts in one small SQLite file for each folder. How it was measured is in [Performance](../../PERFORMANCE.md#many-thousands-of-memories).

*Measured on December 31, 2026, on one fast computer with Windows, 32 threads and 64 GB. Projects, notes and members were made up, and the projects had no sessions. Page Projects was measured in Chrome with a graphics card, the part of the page alone. A slower computer needs more time. macOS and Linux were not tried.*

## Your decisions

| Confirmed preference | Behavior |
| --- | --- |
| Project header | Keep **Overview**, **Running** and **Sessions** visible. Collapse the other destinations as much as possible. The proposed menu is **More**. |
| Member notes | Only your click on **Share** makes an own note available to the project. |
| Default MCP permission | **Ask first** lets members read freely and asks you before changes. |
| Ask everyone | List members whose clients are unavailable and continue with the rest. |
| Member removal | Unassign only the departing member from open tasks. Keep any other owners. |
| Member appearance | Start with the project character and distinguish members by their outfits. |

### Other proposals

| Question | My suggestion |
| --- | --- |
| Where is the team saved? | [In SQL](#the-team-is-in-sql), in the database that has your projects already. A file to share a team through Git can come later, without the rights. |
| Vectors for the memory? | [Not now](#are-vectors-needed). Search words come first. The storage is ready, so nothing has to be converted later. |
| Where does Team open? | From **More**, next to Tasks when Tasks is enabled. |
| Should the 24 new characters also be offered as project icons? | Yes. They are drawn for it, and the dialog for the icon stays the same. |
| How many answers at a time? | Three. More would use up your limit faster and slow down the computer. |
| Do the members have names such as Rivet and Lens? | Yes. A short name is easier to say and to type after `@`. |
| Which default for skills, servers and memory? | *Project + own*. A member then knows everything that you have taught the project. |
| engram itself, or only its technology? | The technology: SQLite FTS5 over the Markdown files that are there. engram could be offered in Discover for people who already use it. |
| One index for each project, or for each member? | For each project. It is the fastest, and it can always be made again. |
| How many members may work at the same time? | Three at first, and you can change it. Each one needs about 250 MB. |
| Repair the pages Projects and Memory for 100 projects before the team? | You agreed, and both are done. |
| Repair the search of memory before the team? | Done. It helps every project and every client, also without a team. With real notes and search words it finds 29 of 40 instead of 1. |
| Repair OpenCode and `codex exec` before the team? | Yes, both help without a team too. OpenCode gets its own prompt back, and the instructions of a project get stronger in `codex exec`. |
| What comes first? | The search of memory. Then members and **Who** in New session, then tasks for members, then Ask everyone. |

## What the mock leaves out

- The mock has one owner on Tasks. The app preserves multiple owners and custom columns.
- The mock uses English. The app supports English and Vietnamese.
- The other pages show only one sentence, because nothing changes there. On Tasks, Sessions and New session, only what has to do with a member works. The terminals show fixed text.
- Two ideas are left out on purpose, because they would change Tasks: a second member who checks the work, and members who suggest who goes on.
- Project icons that somebody has drawn themselves. How a hat sits on them is open.
- Changing the first message, the model or the effort for one member.
- What happens when a plan reaches its limit in the middle of a round.
- The question that *Ask first* asks, and the page of the project where its own rules are changed.

## Verification checklist

1. Start the same member in each client. Ask it for its name, its role and its skills.
2. Try to use a server that the member does not have, and a tool that is locked. Fledgent has to refuse both, also in a session that was open before the lock.
3. Ask a question that invites a change, such as *Repair this*. Compare the files before and after, in each client.
4. Give the same ten tasks to a member and to a session without one. If the results are not better, the roles are only decoration. The test of *Always* is described [above](#not-measured-yet).
5. Verify each follow-up uses the same terminal and that a pass leaves no empty message.
6. Repeat the [trial of the search](#how-a-note-is-found) with searches that real sessions have made. See if Codex and OpenCode also keep the line with the search words.
7. Give two members identical own notes. Check that search, direct reads and Optimize keep the notes separate. Share one, verify access from a fresh session, undo and verify again.
8. Look at the figures on real projects in all ten themes, at 20 px.
9. Repeat the [numbers for 100 projects](#100-projects-with-100-members-each) in the app itself, with real sessions, and on a computer with 8 GB.
10. Check the three visible tabs and the remaining pages in **More** in English and Vietnamese at narrow and wide widths. Verify that keyboard navigation and waiting counts still work.
11. With and without vault credentials, check that **Ask first** permits reads without extra member approval. Changes and unclassified calls require approval each time. Denied, unanswered and locked calls must never reach the tool.
12. Try **Ask everyone** with some clients unavailable, then with all clients unavailable. Verify the skipped names and recipient count. No skipped member starts a session.
13. Remove a member who owns one task alone and another with a co-owner. Reopen both files and check the owners, status and history. Undo the removal and check again.
14. Add two members, change the project character and check that both follow the new character while keeping their distinct outfits.

The mock was checked in Chrome only: 142 checks of its buttons by a script, 22 places in six window widths from 400 to 1920 px, and the contrast of the text in all ten themes. The 24 characters of today were compared with the app, pixel by pixel in six colors: no difference. All pieces were drawn on all 48 characters. For the text of a member, the real clients were started with a stand-in for the model.
