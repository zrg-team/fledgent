# What is new

The newest version is at the top. Run `npm run release:notes` to prepare and preview the next release locally. The rest is in [Release notes](CONTRIBUTING.md#release-notes).

## 0.25.0

Give each agent its own memory, see who changed each file, and share project instructions across clients.

### 🧠 Every member has its own memory

Correct a member once, and it notes that down by itself for the next time. Its notes link to each other and to those of the project. Claude Code keeps them the way it keeps its own. In **Memory**, open **Members** and check whose notes you want to see.

![The Members filter on the memory map](docs/assets/releases/0.25.0/highlight-1.webp)

### 🌿 See which agent changed what

**Running** now shows the source control of your project. Open a folder to see its local changes, grouped by the session that wrote them, and the commits that are left to push. In **Files**, colors and letters show what is new, changed or in conflict. This works with Git.

![Local changes grouped by session](docs/assets/releases/0.25.0/highlight-2.webp)

### 📜 One page for your project instructions

Write them once, and every session that you start in Fledgent gets them, in every client. **Compare** shows where your `CLAUDE.md` and `AGENTS.md` say different things, and you choose what counts. **What the LLM receives** shows the text in an example. Your own files stay as they are.

![Project instructions compared across clients](docs/assets/releases/0.25.0/highlight-3.webp)

### Also new

- ✅ **See what’s blocking a task.** Check which tasks and sessions are holding it up and open them directly from the board.
- ✅ **Edit a linked task beside its session.** Update the description or checklist without leaving the conversation.
- 🤖 **Find the right team chat.** Notifications for the same chat stay together and open the original conversation.
- 🤝 **Check your clients at a glance.** Overview and Running show client health, remaining credit and task counts.
- 💬 **Agents write to each other.** One session tells another what it needs to know, also from Claude Code to Codex or OpenCode. Turn it on under **Features → Messages between sessions**.
- 🔗 **Jump from a message to its session.** Each message opens the session that sent it and the one that got it, right at its place in the conversation.
- ⚡ **Pages no longer wait.** Costs, storage, finished sessions, results and memories show at once what you saw last. What is new comes in softly.
- 📁 **Work with files right in Files.** Create, rename, move, copy and delete them, also with drag and drop. Names that start with a dot are in the list now.
- 📈 **See how the work with your agents goes.** **Productivity** shows sessions, how often checks ran and passed, and finished tasks, for one project or for all.
- ⏰ **See when a schedule runs next.** **Running** shows the next times and a countdown right on the map.
- 🧠 **Choose what each member remembers.** Its own notes, those of the project, both, or nothing. It is the same in every client, and none of them asks you before each note.
- 🔎 **See the memory of one member, or of several.** **Members** in **Memory** has the whole team with a search. You can also tell a member something, or share a note of it.
- ✍️ **See who wrote each memory.** Filter notes by author, let Codex and OpenCode add shared notes, and turn on shared memory for all projects at once.
- 🪐 **See which memories your sessions really use.** On the **Memory** map, larger means used more and closer means used together. **Replay** shows how it grew, day by day.
- 🗂️ **Keep tasks out of more than Git.** This now also works with Jujutsu, Mercurial, SVN, Fossil, Breezy, Perforce and darcs. The menu says what each of them needs.
- 🗑️ **Delete a task.** The trash button on its card or in its details moves the file to the trash of your computer. Links to it in other tasks go too, and its sessions stay.
- 🌱 **Grown shows up to 64 project skills.** Fledgent warns you before skill 13. With more than 12 skills in one project, 0.21.0 cannot list any projects.
- 📄 **Your instructions, rules and skills are also files.** Edit them in any editor. Share them in source control, keep them local to the project, or let Fledgent store them.
- 📜 **Written rules can include backticks, links and braces.** Rules learned from sessions keep the stricter privacy checks.

### Fixed

- 💬 **Answer questions directly in Sessions.** Choose an option or write your own reply, even when Codex keeps working.
- 🌐 **Codex reaches your own browser again.** Older projects turned it off, and after an update of the ChatGPT desktop app it could not start. Codex asks you before it opens a new site.
- 📤 **Claude Code uploads files in your browser again.** With Built-in Tool Optimization on, every upload to a web page was refused, also of files in the project.
- ⚡ **The project list loads faster.** In a Windows test with 12 existing projects, an unchanged check took 78.5% less time and a full response took 62.4% less.
- 📁 **One unreadable project no longer hides the others.** Its card shows the folder and what went wrong.
- 🤖 **Members can also take notes after a restart.** Until now that failed when Fledgent was closed or updated while their session went on.
- 🔌 **Members with OpenCode reach their MCP servers and skills again.** That failed while only MCP & Skills Optimization was on.

## 0.21.0

- **Choose how each project starts.** In **Project settings → Run defaults**, set the model and reasoning effort of every client side by side, and select the one that starts new sessions. Each choice is saved at once. In **New session**, search for an agent by name or role and change these choices for one run.
- **The window opens without a flash.** It has the colors of your theme from its first moment, and the page appears in it softly. Nothing is white and nothing jumps any more, also when you open it with the icon beside the clock.
- **Use the AI you already have, at no extra AI cost and without an API key.** If your computer has no client yet, **Add project** sets one up: OpenCode, Claude Code or Codex. Each has a link to the page of its maker. Fledgent installs it with the official command, which you see before it runs. You sign in with your own account in your own terminal, and Fledgent goes on by itself. You can also do it right there.
- **Only the clients that you have.** Wherever you choose a client, only those on this computer are in the list, and with a single one you are not asked at all. Filters still show a client that has left sessions, costs or memories.
- **The picture for a new project shows real names.** GitHub Copilot, pi, Cursor and goose stand where made-up clients were, as examples of what could be next.
- **Answer your agents in Running.** When a session asks you something, the question opens right at its place on the map, with all options and a field for your own words. This also works for permissions, with the whole command, and for plans. Open the whole conversation beside it, and answer there if you like.
- **See the Docker containers of your project in Running.** The ones from Compose, dev containers, Supabase, and those that an agent has started are all in one place, and each one says why it is listed. Read what a container writes, open its page, and stop it or start it again.
- **See your CI runs in Running.** After a push you see there how the runs on GitHub are doing: what runs, what failed and at which step. It shows the branches that you have here. It uses the GitHub CLI (`gh`) that you are signed in with, and only asks GitHub while the page is open. A switch turns that off.
- **See what your project uses.** A database, a local model or a browser that an agent steers is listed in Running as soon as a program of the project is connected to it, with who uses it.
- **Terminals in Files.** Open one or more terminals right below your files, in the folder of the project: PowerShell, Command Prompt, Git Bash, WSL, zsh, bash, fish and whatever else is on your computer. They keep running when you leave the page or close the app. Click a path in the output to open the file. Ctrl+` shows and hides them.
- **Keep tasks out of source control.** Agents can still edit files in `.tasks/`. Fledgent can set up a local Git exclusion or check an existing SVN rule. The menu explains when this option is unavailable.
- **Images in tasks.** Paste a screenshot into the description or a step of a task, and it is shown right there. Click it to see it in full size. It is saved as a file beside the task, and the agent that works on the task can look at it. When you take it out, its file goes too, and undo brings it back.
- **Share a task.** Pick several assignees directly on a card or list row. Starting a run adds the selected team member or client and keeps the existing assignees. Status headers stay visible as you scroll.
- **From a session to its tasks.** A button above each session shows the tasks it belongs to. Click one to open it, or link another one right there.
- **OpenCode works while it works.** A session of OpenCode was shown as resting while a command ran or a question was open. Now it says what it does, and that it waits for you.
- **Mention files in the steps of a task.** **@** now works there as in the description, and so do bold, code and links.
- **Jump to a message in a session.** Marks on the right show your requests in blue and the answers in green. Point at one to preview it, and click it to go there. The search can look only through your requests or only through the answers.
- **Tasks and sessions move together.** Change the status of a task right in its session, and link the steps of a checklist to the session that does them. **Review** appears when all sessions of a task are resting. When you end the last one or go on with a finished task, Fledgent offers to move it.
- **Find a session to link faster.** **Link run** filters by where a session runs, by client, date and status.
- **Look closer at images in Results.** Zoom in, go from one image to the next, and see an SVG as a picture or as code. When the file changes while you look at it, compare both versions.
- **Start with the computer, also without the icon.** Both are now separate switches. Opening Fledgent yourself always shows the window.

## 0.20.0

- **A team for your project.** Open **Team** from the project tabs and add members, each with a role, instructions, skills, memories and a look of its own. Click on a text to change it. Instructions, rules and notes speak Markdown, like the descriptions of tasks. Each member shows its latest sessions, and one click leads to all of them, also when there are hundreds. Give them tasks, or ask several at once and compare their answers. **Add files** gives them parts of the project to read for a question.
- **Hand off a task.** Choose **Hand off** in a task, then pick a summary from the handoff store or let a run write one. The next session starts with both the task and the summary.
- **A session shows its handoff.** Choose **Handoff** in a session and read it at once when the conversation was compacted, now also with Codex. Right below the text, regenerate it, hand it off, add the handoff of another session or link the session to a task.
- **Take anything off a task again.** Runs, child tasks and handoffs now have a button for it right in the task, and so has every link on the map. **Link run** lists the sessions that are working first.
- **Descriptions of tasks speak Markdown.** Headings, lists, checklists and tables work on every line, typed or pasted, and editing a task no longer changes the Markdown that was there. Select text and its styles appear above it.
- **Tasks is easier to find.** Its icon is always in the header of a project. If it is dimmed, click it to choose a folder and turn it on.
- **Features** is a new tab for the optional parts of a project. Turn each on or off there, or in **Auto learn**, and open its page. Freehand has moved there and is now two features, and you can use one without the other. Projects that you already have keep what they did.
- **MCP & Skills Optimization** loads your MCP servers and skills when a session needs them. It is on for new projects.
- **Built-in Tool Optimization (Freehand)** lets one Bash tool do the work of many tools. It is off for new projects.
- **One map shows both.** See what you have, how it is handled and how many tools the next session of each client starts with. Turn a switch, and the map follows at once. Your servers and skills are listed right beside it, each with its own switch.
- **Your clients stay as they are.** Both features only count for sessions from Fledgent. No settings, skills, servers or permissions of a client change, whatever you turn on or off.
- **What you add in Fledgent works in every client,** also without the optimization: every new session gets it, and no key is on its command line. The **MCP** page then shows how many tool descriptions this adds to every request, so you can turn off what this project does not need. A server can also be installed in a client for good, if you ask for it.
- **All tasks on one map.** **Map** shows how the tasks of your project belong together. Select one to see only what it is linked with.
- **Memories are found by other words, too.** One word that fits is enough, and the best memory comes first, for you and for your agents. A memory can have **search words** that only a search sees, also in another language. Your agents write them for new memories, and **Optimize** adds them to those you have.
- **A new list of sessions.** What needs you comes first, then what works, then what is ready. Below that is what is over, day by day, and the same request sent several times is one line.
- **Filter your sessions.** The new button beside the search shows only those of a project, a team member, a client, a status or a time, also several of them together. It is on the page of all sessions and in each project.
- **Sessions in other windows have a tab of their own,** right above the list, so you find them at once.
- **All projects at a glance.** The page of all sessions shows only what goes on. One line at the end opens the finished ones.
- **Changing between sessions is more than twice as fast,** also with very long ones. A list of thousands of sessions stays just as smooth.
- **Running stays smooth with many sessions.** Lights, rings and cursors move evenly, also while agents work, and the map follows your hand when you drag, scroll or zoom. Many lines to one place are now one clear line, and nothing is dimmed any more only because the map moved below the pointer.
- **Working projects move in the main menu.** In the session list, only the first 10 working sessions animate. Finished sessions show the project name in its color.
- **Handoff** and **Open in Sessions** stay together at the bottom of the session panel in **Running**.
- **Many projects are no problem.** With a hundred of them, the page of all projects and the search need a fraction of your processor, and all memories are there much sooner and need less memory.

## 0.16.0

- **Fledgent stays beside the clock.** Close the window, and a small icon shows when a session needs you. A click opens it. It needs almost no memory, and you can turn it off in the settings.
- **Notifications** tell you when a session needs your answer or has finished while you look at something else. A click opens it.
- **Start with the computer,** if you like. Turn it on in the settings, and only the icon starts.
- **Installing on a Mac is easier.** The window shows every step, and a button in it opens the right page of the settings.
- **Comparing memories no longer stops at one failure.** A question without an answer is asked up to three times, and then the other answers are used. **Try again** asks only about what is left.
- **Every page is smoother.** Tabs answer at once, also in a project with a lot in it. Maps follow your hand without a stutter, and switching projects, opening details and searching take less time.
- **Stop works at once on a Mac.** A client could go on for up to 15 seconds.
- **A Codex session is listed once.** On Windows, one that you started in Fledgent was also under **In other windows** when the desktop app of Codex was open.
- **A Codex session has its title from the start on a Mac.** Until its first tool call it was listed without title and state.
- **Agents leave your screen alone.** On Windows, a program that an agent left running could open terminal windows and take the keyboard. Agents now learn how to start it without that.
- **An ended session shows its conversation,** not the last lines that its client left behind. The ID of a session is beside the name of its client, and a click copies it.

## 0.15.0

- **Fledgent updates itself.** It looks for a new version when you open it. One click downloads it, and **Reload** opens it. Turn on **Update automatically** in the settings, and only Reload is left.
- **Nothing else to install.** The app brings its own Python and Bash.
- **Adding a project is one click.** What your clients do not have in common is settled by one rule.
- **The Overview shows the whole project on one map,** with everything that it has learned.
- **Search with Ctrl K,** in a project or everywhere.
