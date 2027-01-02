# Fledgent guide

How to work on your project with Fledgent: see everything about it, put agents to work, and let it learn from sessions, documents, skills, tools and rules. For terminal commands, see [CLI.md](CLI.md). For what is stored and sent, see [PRIVACY.md](PRIVACY.md).

In this guide, *your project* is a folder that you opened in Fledgent, with everything that is known about it. An *agent* is somebody who works on it, such as a session of Claude Code or Codex.

## Requirements

| Needed for | Requirement |
| --- | --- |
| Building, and the command `fledgent` | Node.js 22.23.1 or later in the 22.x line, or 24.x |
| Building | Rust stable (`cargo`) |
| Running clients through Fledgent | At least one client installed and signed in: Claude Code, Codex or OpenCode. If you have none, [the app installs one](#without-a-client) |
| Building the desktop app | The [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS |

You do not need an API key. Fledgent uses the clients that you are signed in to.

You do not need Python or Git Bash either. The app brings its own Python, which other programs do not notice, and on Windows a small Bash for computers without Git for Windows. If you have Git for Windows, sessions use its Bash, with everything that you have set up there. Git itself is not included.

## Install

Download the app from [the newest release](https://github.com/zrg-team/fledgent/releases/latest). It needs nothing else.

| System | File | The first start |
| --- | --- | --- |
| Windows | `…-setup.exe` | Installs for you alone, without an administrator. If Windows says that it protected your PC, select **More info** and **Run anyway** |
| macOS, Apple chip | `…_aarch64.dmg` | Drag Fledgent into **Applications** and open it. macOS stops it once: select **Done**, not **Move to Trash**. Then double-click **Open Settings** in the window of the download, or open **System Settings → Privacy & Security** yourself. Scroll down there and select **Open Anyway**, then again in the question that follows, and enter your password |
| macOS, Intel | `…_x64.dmg` | The same |
| Debian and Ubuntu | `…_amd64.deb` | `sudo apt install ./Fledgent_…_amd64.deb` |

Both ask because the app has no paid certificate of Microsoft or Apple. Later versions come [with one click](#new-versions).

### From the source code

```sh
npm ci
npm run setup
npm start
```

`npm run setup` builds the app. The first time it also downloads what the app brings, about 25 MB, and 65 MB more on Windows. `npm start` opens the interface in your browser. Keep the terminal open while you use it, and press Ctrl+C to stop. You can also start it with `Start-Fledgent.cmd` on Windows or `sh Start-Fledgent.command` on macOS and Linux.

To look around with sample data only, run `npm run demo`.

### New versions

The installed app looks for a new version each time you open it. When there is one, **Notifications** has it at the top, with **What is new**:

1. Select **Update**. It downloads while you go on working.
2. Select **Reload**. The window closes for a moment and opens again with the new version. Sessions in the terminals go on. If Fledgent is doing something that would stop, such as testing a skill, the line says so.

**Settings** shows which version you have. **Check now** looks again. With **Update automatically** the download starts by itself, and only **Reload** is left. It is off at first.

If something goes wrong, the line says what, and you keep the version that you have. On Linux, your system asks for your password at each update. A version that you built from the source code does not update itself.

### Startup and the system tray

The installed app has an icon in the taskbar on Windows, in the menu bar on a Mac and in the panel on Linux. It stays when you close the window, and sessions in the terminals go on as before.

- **An orange dot** means that a session needs you. The menu names it, and a click opens it.
- **A green dot** means that sessions are working.
- **A click on the icon** opens the window. On a Mac and on Linux it can open the menu first, with **Open Fledgent** in it.
- **Quit** closes the window and takes the icon away. Sessions and learning in the background go on, and the icon comes back the next time you open Fledgent.

While the window is closed, the icon needs about 2 MB of memory on Windows, 5 MB on Linux and 40 MB on a Mac. It looks at the sessions every 5 seconds while one is working, once a minute while one is only open, and not at all when none is running. To hide the icon, turn off **Show system tray icon** (**Show menu bar icon** on macOS).

**Desktop notifications** tell you when a session needs your answer, has finished or closed with an error, and when other work in Fledgent is done. They only come while you look at something else, also when the window is closed. A click opens the session. Several at once become one. A Mac asks you the first time whether Fledgent may show them.

Opening Fledgent yourself always shows the window on the first try, even when the icon is hidden.

**Launch at startup** (**Open at login** on macOS) is off by default. Turn it on to start Fledgent automatically when you sign in. With the icon off, the window opens at sign-in. Turning off the icon keeps your startup choice.

When both switches are on, **Start in the background** lets you keep the window closed until you open it yourself. This option is on by default.

Before removing Fledgent on macOS or Linux, turn off **Open at login** or **Launch at startup**. The Windows uninstaller does this for you.

Windows puts a new icon behind the small arrow beside the clock at first. Drag it out from there to see it all the time.

Some Linux desktops show no such icons by themselves. GNOME needs the extension *AppIndicator*.

## Finding your way

The main menu is on the left. The button beside the logo collapses it to its icons, and the round button on its edge brings it back. Ctrl+B does both. It collapses by itself when you open a project. On all pages of the main menu it stays as you left it.

- **Search**, at the top, leads to anything in the app, wherever you are. Ctrl+K opens it too. See [Searching](#searching).
- **Projects** lists your projects, each with its folder. Select one to open it, or **Add project** to add another one. See [Adding a project](#adding-a-project). The **…** menu of a card changes its icon or deletes the project. See [Deleting a project](#deleting-a-project).
  If a saved project cannot be read, its card shows the name, folder and reason. The folder name stands in when the saved name is missing. This card has no actions. Other projects still open normally.
- **Sessions** is where your agents work, as many at the same time as you like. A number shows how many run, and it turns orange when one needs you. See [Working with agents](#working-with-agents).
- **Memory** shows what your clients remember, for all projects and for each of them. See [Memory](#memory).
- **Apps** makes a project ready for one kind of work, such as short videos, slides or sprite stacks. See [Apps](#apps).
- **Cost** shows the subscriptions on this machine and what every folder on it used. See [Usage and costs](#usage-and-costs).
- **[Productivity](PRODUCTIVITY.md)** compares project sessions, checks and harness performance. It works with Tasks off. With a board, select **Task outcomes** to inspect solves by agent or client.
- **Storage** shows how much room the sessions and programs of your clients take on this computer. See [Storage](#storage).
- **Notifications**, at the bottom, shows what is running in every project, also what a project learns by itself in the background. The ring around the bell and the number show how far it is. Select it for the list, and a task for its details: which step it is at, what it has found and how long it has been running. When a client is asked for it, **Questions and answers** shows [what is asked and answered](#what-fledgent-itself-asks). Finished and failed work stays in the list until you clear it or close the app. Different projects can work at the same time.
- **Settings**, at the bottom, has the language, the MCP key vault, [new versions](#new-versions) and the theme. Choose one of the dark or light themes, let it follow your system, or make your own from a background and an accent color. On a light theme you can keep the terminals dark.

Select the project name to search by name or folder, switch projects without leaving the current tab, or return to **All projects**. The header shows the project name and keeps folder paths in the switcher.

**Overview**, **Running** and **Sessions** always show their names. Hover over another icon or focus it with the arrow keys to see its name. Pause to see what its group is for and which tabs are available. Press Enter to open the focused tab.

- **Project activity** includes **Overview**, **Running** and **Sessions**.
- **Collaboration** includes **Tasks** and **Team**. While Tasks is off, its icon is dimmed. Click it to choose a folder and [turn it on](#tasks-and-runs).
- **Resources** includes **MCP**, **Skills**, **Results** and **Files**.
- **Agent context** includes **Memory**, **Grown** and [**Features**](#features).
- **Project apps** shows **Apps** when the project has apps.
- **Project usage** includes **Productivity**, **Costs** and **Storage**.

At the top right, the clock opens **Activity** and the gear opens project **Settings**. **Auto learn** has the switches for [learning](#learning-automatically) and [optimizing memories](#optimize-memories) automatically, and at the end those of the [features](#features), which are closed at first. It says whether the project does any of this by itself.

To give a project another picture, choose **Customize icon** in the **…** menu of its card, or select the palette beside it in the switcher. The same editor is available in its **Settings**, and when you add a project under **Name, icon and client**.

- **Character** lets you combine a character, expression and accessory. **Shuffle** tries a new combination.
- **Draw** starts a 16 × 16 pixel drawing from a template or a blank grid. Drag to paint, or move with the arrow keys and press Space. You can mirror strokes, fill areas, erase and undo.
- **Colors** lets you recolor the body, details and eyes using swatches, a color picker or six-digit hex codes. Drawings use these colors too.
- **Animation** sets the usual motion, speed, intensity and effect. By default, each icon reacts to its own project. A project can be testing while another sleeps. A request for your input takes priority over other work in that project.
- **Preview** lets you try all 20 scenes. Idle icons follow local time, weekends and special dates. Between 10 p.m. and 6 a.m. they sleep until work starts. Choose a specific animation for working or waiting to override that reaction, or turn off **React to project activity, time and date** to keep your usual motion.

Select **Save** to keep your choices for this project. **Reset** followed by **Save** restores its original icon. In the main menu, working projects animate automatically. Other icons move on hover. In **Sessions**, the first 10 working sessions animate in list order. A team member keeps their own outfit and uses the project’s animation for that session’s activity. The rest stay visible with still icons. To stop all movement, choose **Still**, keep the same animation for all states and set the effect to **None**. The device’s reduced motion setting pauses the animation of all icons.

## First steps

1. Select **Choose project folder** and [add your project](#adding-a-project). When you open it, Fledgent reads its past sessions by itself: how many there are, which check commands passed, and conventions you repeat. That is local and calls no model.
2. Let it learn from the context you have. The **Grown** card on the **Map** lists every skill, with where it is from and how far it is:
   - **From sessions.** What comes back in your sessions becomes a skill: a rule that you repeat, the check commands that worked, or a short text on how a task is done. **Find skills** in the card reads the session history. A text needs three sessions that qualify. If there are too few, it tells you so.
   - **From documents.** Select **Add** in the **Documents** card and choose what was found in your project, or other files and folders. See [Learning from documents](#learning-from-documents).
   - **Test** lets a client you are signed in to solve short tasks with and without the skill. If the answers get better, your project gets it. The test usually takes 5 to 15 calls and has no limit unless you set one. You can open other pages meanwhile, or stop it at any time.
   - **Publish** is the button for a rule. It is one sentence that every session starts with, so it has no test. Open its row to see where it is from, or to dismiss it.
3. Select **Run agent**, choose a client and select **Start session**. The session opens in the app, on the **Sessions** tab of the project.

To let all of this happen without asking, see [Learning automatically](#learning-automatically).

The sessions are read when there is a reason to: each time you open the project or its **Running** tab, when a session there ends or stops, and before the project learns by itself. While nothing happens, they are read once an hour. **Rescan** reads them at once. To keep proposals up to date while the app is closed too, turn on **Read sessions in the background** in the project's **Settings**, where you also set how often it reads them at least. The default is once an hour. It is not an OS service, so you may need to restart it after a reboot.

## Without a client

If none of Claude Code, Codex and OpenCode is on your computer, **Add project** sets one up first. Fledgent has no AI of its own to sell: agents work with the plan that you already have, so there is no extra AI cost, and Fledgent never asks for an API key. What they do counts toward the limits of your plan, as when you use the tool yourself.

1. **Choose your tool.** OpenCode is chosen at first, because it works with the most providers. The link on each card leads to the page of its maker.

   | Tool | Works with | Good to know |
   | --- | --- | --- |
   | [Claude Code](https://claude.com/product/claude-code) | Your Claude plan | Included in Pro, Max, Ultra, Team and Enterprise. The free plan does not have it |
   | [Codex](https://openai.com/codex/) | Your ChatGPT plan | Included in Plus, Pro, Business, Edu and Enterprise |
   | [OpenCode](https://opencode.ai/) | GitHub Copilot, Google, Azure, Amazon Bedrock, models on your computer and many more | It asks for your provider when you sign in. GitHub Copilot works with every plan that has Copilot Chat, also the free one. Some other providers need a key of their own, which you give to OpenCode |

2. **See the command, and set it up.** It is the one from the maker of the tool. It runs in a terminal on the page, so you can follow it. Fledgent only tells the installer of Codex not to ask whether it should start Codex. You can also run it in a terminal of your own, and the page goes on when you come back. On Windows, the command of OpenCode needs Git Bash for that.
3. **Sign in, in your own terminal.** Copy the command from the page and run it, on Windows in PowerShell. Most tools then open a page in your browser. So your login stays between you and the tool. Fledgent only asks the tool every few seconds whether somebody is signed in, and the page goes on by itself. If you prefer, **Sign in here** does the same in a terminal on the page.

If something does not work, the terminal says why. You can try again, choose another one, or sign in later. **Continue without one** adds the project first, and **Install one** brings you back.

## Adding a project

Each client knows something else about your project. So Fledgent compares them first, and gets all of them to the same state before you start. That takes a second or less, calls no model, and saves nothing until the last click.

1. **Choose the folder.** Fledgent lists the folders in which your clients have worked. **Choose folder** opens the folder window of your system for any other one, and **Start a new one** makes a folder.
2. **See what does not match.** You see who knows what, and how many instructions, skills and MCP servers are missing or different. **Fix all automatically** settles them with one click. Where nothing shows which version is right, one rule decides for all of them: the newer one, what most clients have, or what one client has. What nobody should decide for you stays as it is, such as a server that a file of the repo names.
3. **Look into it, if you like.** The list has an answer for each entry already. Filter by kind or by problem, search, open one to compare both versions, and choose another one.
4. **Say what you are building,** for a new project. Every session starts with it.
5. **Choose what happens by itself.** Each card says what it costs from your plan:

   | Card | What it does | At first |
   | --- | --- | --- |
   | **Stay in sync** | [One memory for all clients](#one-memory-for-all-clients). What differs later is settled by the same rule. The provider of each client gets the memories, too | On |
   | **Tidy memories** | [Optimizes memories](#optimize-memories) automatically | On for a folder that is in use already |
   | **Grow** | [Learns from your sessions](#learning-automatically) | Off |
   | **Load when needed** | [MCP & Skills Optimization](#mcp--skills-optimization): sessions load servers and skills when they need them | On |
   | **One Bash tool** | [Built-in Tool Optimization](#built-in-tool-optimization-freehand): Bash does the work of many tools of the client | Off |
   | **Message each other** | [Messages between sessions](#messages-between-sessions): an agent tells another session what it needs to know | Off |

   **Name, icon and client** changes how the project looks and which client is suggested first.
6. **Choose where its files go.** Instructions, rules and skills become files that you can edit with any program. They are in the project and shared with it, in the project but not in source control, or managed by Fledgent, so that your folder gets no new file. In a folder with source control, the second answer is chosen at first. Tick **Tasks** to put the [tasks](#tasks-and-runs) in the same place. **Show them** lists every file before it is written. See [Instructions, rules and skills as files](#instructions-rules-and-skills-as-files).

   If somebody has shared such files with the project already, Fledgent asks whether to use them, and shows their text before.
7. **Finish setup** saves all of it at once. None of your own files changes. The last page shows what each client is told, and **Show me around** leads through the project.

**Finish later** saves only the project. A button on its **Overview** brings you back to where you were.

Everything can be changed afterwards: the switches under your project on the [Map](#project-map) or under **Auto learn**, and what was settled in **Your clients**.

## Overview

**Overview** opens when you select a project from **Projects**. If you already have a project open, switching projects in the sidebar keeps the current tab. Use the switch at the top to choose **Summary** or **Map**. Fledgent remembers your choice for each project.

### Summary

Check what needs a reply or review, see live sessions and task progress, and open recent results or activity. Select a section heading to see its full list. The top row shows the session count, storage used, and tokens and estimated cost for the past seven days. Select a client, tool or resource to inspect it.

### Project map

Choose **Map** to explore how the parts of the project fit together. From left to right, the map shows four groups.

1. **What it learns from.** Your **Sessions** and your **Documents**, with what became of them.
2. **What it has.** The **Grown** card lists its skills, and below it are its **Memory** and what you gave it: **Instructions**, **MCP servers**, **Installed skills**, **Apps**, the command-line tools of this computer, the [features](#features) and the project folder.
3. **Your project,** in the middle of it all. It says how much it has learned and how much of that is from this week. Below are the five things that it can do by itself, each with a switch: learn from sessions, learn from documents, [optimize memories](#optimize-memories), use [one shared memory](#one-memory-for-all-clients) and [sync instructions and skills](#what-your-clients-do-not-have-in-common).
4. **Who works with it.** **Your clients** with what each of them gets and [what they do not have in common](#what-your-clients-do-not-have-in-common), the sessions that are **Running** now, and the newest **Results**.

**Every node opens in its place.** Select it for what is in it, and select one of its lines for more. **Details** opens all of them at once, and **Compact** closes them. Nodes make room for each other, so nothing is covered. You can drag them, and the map keeps their places.

**The usual next step is a button on the node:** rescan the sessions, add documents, a server or a client, test or publish a skill, write a memory or your own instructions, start a session, open a result or the folder. All of it happens on the map. Only links with the name of a page, such as **Open Sessions**, and the arrow in the head of a card lead to another page.

**What waits for you is orange,** and the button at the top right has the number. Select it for the whole list, with a button for each entry.

**When your clients do not know the same,** the node says so in orange, and so does the switch that solves it:

- **Memory** shows how many memories are **not shared**. Select it to open the **Memory** tab, where one switch shares them.
- **Instructions** shows how many **mismatches** there are. **Sync** on the node solves them and those that come later. Select the number to see them first.

Both only count the clients that work with this project.

The bar at the bottom has what concerns the whole project: **Rescan**, **Profile** and **Optimize project**.

### Skills on the map

Everything that grows in your project is a skill, however it is kept: a text that a client loads when it needs it, a rule that every session starts with, or the commands to run after a change. Each has a row with its source, its status and its result:

| Status | What it means |
| --- | --- |
| **Draft** | It was found or written, and nothing uses it yet. Test it or publish it |
| **Testing** | A client answers short questions with and without it |
| **Published** | Your project has it. Beside it are the right answers before and after, or that it is in every session |
| **Left out** | It did not help, or it says the opposite of a rule that you have. Open the row for the reason. You can still publish it |

Six skills have a row at first: what waits for you, then what is new and what has the best proof. The last line opens the others. With [learning by itself](#learning-automatically) on, nothing here waits for you.

### Instructions

Every client reads files of its own before your first request. The **Instructions** node lists the ones that apply in this project. Select a file to see who reads it, and why another client does not.

| Client | In the project and above it | For all projects |
| --- | --- | --- |
| Claude Code | `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md`, the files they import with `@`, and `.claude/rules`. `AGENTS.md` only when there is none of these `CLAUDE.md` files | `~/.claude/CLAUDE.md`, `~/.claude/rules` and its own memory of the project |
| Codex | `AGENTS.override.md` or `AGENTS.md`, from the root of the Git repo down to the project | `~/.codex/AGENTS.override.md` or `AGENTS.md` |
| OpenCode | `AGENTS.md`, or `CLAUDE.md` where there is none, and the files named in its settings | `~/.config/opencode/AGENTS.md`, or else `~/.claude/CLAUDE.md` |

The first row, **Your own instructions**, is the text that Fledgent adds to every session it starts, in every client. Select **Edit** to write it. They are saved in Fledgent and not in your repo, and the next session starts with them. **Undo** on the **Learned** page takes a change back. Fledgent never changes the other files.

**Resources → Instructions** is the page for all of this:

- **Write on it directly.** It is one Markdown document of up to 6,000 characters. It is saved when you click away or press Ctrl+Enter, and Esc takes back what you have just typed. Earlier versions are behind the clock.
- **What the LLM receives** shows an example of the request with your text in it. It calls no model.
- **Compare** puts two clients side by side and shows what only one of them is told. **Review** lists these differences, so you can share one version, write your own, or leave them apart. Only clients with a session in this project are in it.
- **Auto sync** settles new differences by a rule. It is the same switch as **Sync** on the node, so it also counts for skills.

### Optimize project

**Optimize project** at the bottom opens a panel on the right where your client improves what the project has: its instructions, servers and skills. Nothing runs yet: click one of the requests, such as **Review everything**, **Find MCP servers** or **Clean up**, or write your own and press Enter. Then the session starts in a terminal. It looks at the files of the project and at what it has now, proposes a short list with reasons, and waits for your answer. The same requests stay below the terminal for when it is done. It can:

- write or shorten the instructions **From Fledgent**, so they are there the next time,
- search, add, turn on and turn off MCP servers for all clients,
- search, install and remove skills of this project. A skill that failed a safety check is not installed: you have to read its warnings on the **Skills** page first.

The changes show up on the page as they happen. Choose another client at the top of the panel. You can close the panel while it works: the session goes on, and is also on the **Sessions** tab. It uses the plan of your client, like any other session. In all other sessions, the commands for these changes are refused.

## Apps

An app makes a project ready for one kind of work. It brings four things together: **instructions** that are read at the start of every session, **skills** with the know-how, **tools** (MCP servers), and a check for the **programs** the work needs, such as Node.js, uv or Blender.

The gallery shows them by kind:

- **Games:** sprite stacks, browser games, small 3D games and pixel art.
- **Video:** short videos, launch films, animated stories, explainer animations, and cutting your own recordings.
- **3D:** objects for the web that visitors can turn, models for Blender, rooms and houses from a floor plan, city models from open map data, and parts for a 3D printer.
- **Design:** logos, icons, landing pages, carousels for Instagram and LinkedIn, posters and other print, and generative art.
- **Sound:** music, sound effects, and audio from your texts.
- **Documents:** slides, data reports, research, diagrams, Excel files, mini courses, CV and letter, and a knowledge base from your files.
- **Software:** small tools in one file, browser extensions, website checks and MCP servers.

The search takes everyday words, such as "a video for TikTok".

1. Select **Apps** in the main menu, or **Start with an app** on the first page, and open one. You see what you get, three requests to start with, and everything that the project will be given. Read any skill or the instructions before you add them, change the instructions, or turn parts off.
2. Choose where it goes:
   - **New project** makes a folder, starts a Git repository in it if you like, and adds it to Fledgent. The location is the folder that holds the project you added last, or `Projects` in your home folder if there is none yet. Below it you can pick another place: where your other projects are, Documents, Desktop or another drive.
   - **Existing project** first shows what will change there. Your own files stay as they are.
3. The setup shows every part. You can leave the page meanwhile. If a part fails, for example without a network, the others are added anyway, and **Try again** gets only what is missing.
4. Write what you want, or take one of the examples, and start. The session opens on the **Sessions** page with your request.

The **Apps** tab of a project shows its apps, whether all parts are still in place, and a field for the next request. There you can also change the instructions or remove an app. Removing asks whether the skills and tools that came with it should go, too. What was made with it always stays. A project can have up to three apps.

Good to know:

- The setup calls no model. Starting a request does, on the plan of the client that you choose.
- Skills from other authors are downloaded from [skills.sh](https://skills.sh) and checked like on the **Skills** page. If a safety check fails, the skill is left out until you have read the warnings and agreed. Many skills come with Fledgent, for example those for short videos, slides, Excel files and website checks.
- Fledgent does not install the programs that an app needs. If one is missing, the page shows the command for it. You can set up the app first.
- Videos, slides, pages and pictures are drawn with the Chrome or Edge on your computer, without a window. Voices, music and the text of a recording are made on your computer, too. Their files are downloaded the first time they are needed, up to a few hundred MB, and the agent is told to name the size first.
- See what came out on the **Results** tab.

## Searching

Open **Search** at the top of the main menu, or press Ctrl+K outside the file editor. Use the arrow keys to choose and Enter to open.

- **Where it looks.** Inside a project, it looks only there at first. The switch at the right end of the field, or the Tab key, changes to everywhere and back. The last row, **Search everywhere for …**, does it once. On the pages of the main menu it always looks everywhere.
- **What it finds.** Sessions, files and folders by name, skills, MCP servers, rules, commands and pages come first. A moment later come earlier sessions, memories, lines of your files and what was said in conversations. Everywhere, it also finds projects, the pages of the main menu, themes and languages. Before you type, an open project shows the files that changed last.
- **How it compares.** All words have to fit, in any order. Capital letters and accents do not matter. A name can be shortened, so `sesslist` finds `SessionList.tsx`, and a small typo is forgiven. The best match is at the top: a name counts more than its folder, and a line that defines something more than one that uses it. Pages and actions are also found by other words for them, such as "usage" for **Cost**, and by the names that they had before, such as "terminals" for **Sessions**.
- **What it opens.** A file opens on the **Files** tab, at the line that was found. A conversation opens at the place where the words were said.
- **What it leaves out.** Hidden files, packages such as `node_modules`, and everything that the project names in `.gitignore`. Files over 1 MB are only found by their name.

If you type more than one word, it also offers to remember them.

## Files

In **Resources**, open **Files**. Expand folders on the left or press Ctrl+P to choose a recent file or search files and folders by name or path. Use the arrow keys and Enter to open a match. Select a folder under the file name to reveal it in the tree. The tree shows files and folders that search skips, including ignored folders and names starting with a dot, such as `.gitignore` and `.tasks`. It leaves out links. Drag the divider to give either side more space.

Use **New File** and **New Folder** above the tree to create items at the project root. Right-click a folder to create items inside it, open a terminal there, or reveal it in the system file manager. Right-click an item to copy its path, rename it, cut, copy, paste or delete it. Delete asks before moving anything to the trash. Save or discard unsaved edits before moving or deleting the file or its folder.

Drag a file or folder onto a folder to move it. Drop on empty space or the toolbar to move it to the project root. Hold Ctrl (Option on Mac) to copy instead. Hover over a closed folder to expand it. Copy and paste within the same folder makes a duplicate. These actions stay within the project and never overwrite an existing item.

In a Git project, ignored entries appear dimmed. Green **U** means untracked and **A** means added. Amber **M** means modified. Hover over the letter to check whether the change is staged. Blue **R** means renamed and red **!** means a conflict. A colored dot marks folders with changes. Committed files with no further changes return to their usual color.

Files open in **Preview** whenever a viewer is available. Files whose name or parent folder starts with a dot stay off the preview server. Text files in these locations open directly in **Source**. For Markdown, HTML, SVG and other editable formats, select **Source** to read or edit the file. Files with unsaved edits and links to a specific line open in **Source**. Pictures, audio, video, PDFs and 3D files use the same viewers as [Results](#results).

In a Markdown preview, select a heading link to jump to that section or a file link to open it in **Files**. Relative links and images start in the document’s folder. For example, `../README.md#quick-start` opens the README one folder up at **Quick start**.

Type directly in the source editor. A dot next to the file name marks unsaved changes. Press Ctrl+S (⌘S on Mac) to save and keep typing. The **…** menu includes **Save all files** for this project. Changes stay in this window when you switch files or tabs. Save before closing the window. If another program changes the file, copy your edits before reloading.

| In Files | Windows and Linux | Mac |
| --- | --- | --- |
| Find a file or folder | Ctrl+P | ⌘P |
| Rename in the tree | F2 | Enter |
| Cut, copy or paste in the tree | Ctrl+X, Ctrl+C, Ctrl+V | ⌘X, ⌘C, ⌘V |
| Move to trash | Delete | ⌘Backspace |
| Show, focus or hide the terminal | Ctrl+` | ⌃` |
| Open another terminal | Ctrl+Shift+` | ⌃⇧` |
| Show or hide the folder tree | Ctrl+B | ⌘B |
| Focus the tree or the editor | Ctrl+Shift+E or Ctrl+1 | ⇧⌘E or ⌘1 |
| Save all files in this project | Ctrl+K, then S | ⌥⌘S |
| Find or replace | Ctrl+F or Ctrl+H | ⌘F or ⌥⌘F |
| Go to a line | Ctrl+G | ⌃G |
| Select the next match or all matches | Ctrl+D or Ctrl+Shift+L | ⌘D or ⇧⌘L |
| Toggle a line comment | Ctrl+/ | ⌘/ |
| Move a line up or down | Alt+↑ or Alt+↓ | ⌥↑ or ⌥↓ |
| Wrap lines | Alt+Z | ⌥Z |

Previews of long text files show only the beginning. Select **Source** to read the whole file. For files over 2 MiB or with more than 100,000 line breaks, the source is read-only and loads as you scroll.

### Terminals in Files

Select **Terminal** at the bottom of **Files** to open a shell in the folder of the project. Open as many as you need, each in a tab of its own:

- **+** opens another one of the kind that you used last. The arrow beside it lists every shell on this computer: PowerShell, Windows PowerShell, Command Prompt, Git Bash and your WSL systems on Windows, and zsh, bash, fish and others on macOS and Linux. Your own shell comes first there.
- Drag the top edge to change the height, or maximize the terminal to use the whole space of the editor.
- Click a file path in the output to open it in the editor, at the line if there is one. With Ctrl (⌘ on Mac) it opens in its own program.
- While you type in a terminal, it gets all keys except those that lead out of it: Ctrl+`, Ctrl+1 and Ctrl+Shift+E.

A terminal goes on when you leave the page, hide it or close Fledgent, so a dev server keeps running. Close its tab to end it together with what runs in it, or type `exit`. What you start there is listed on **Running** under **Not started by an agent**. After a restart of the computer the terminals are gone. If a shell can’t start, its tab stays until you close it, so you can read why.

## Results

The **Results** tab of a project shows what came out of the work: pages, pictures, videos, audio, PDF files, 3D files and texts, the newest first. Nothing has to be started. The list follows the project while agents work, and an open page loads again by itself when its files change.

- **Look at it** in the size of a desktop, a tablet or a phone, or open it in your browser.
- **Turn 3D files.** GLB, glTF, STL, 3MF, OBJ and voxel files open in the tab, with their size, their parts and their animations. Drag to turn them, scroll to come closer, or use the arrow keys. STEP and USDZ files open in another program.
- **Start a website.** If the project has a command that starts it, such as `npm run dev`, the tab offers **Start**. Fledgent runs this command, shows the page and stops it again some minutes after nobody looks. If packages are missing, the button says that it installs them first.
- **See mistakes.** When a page reports errors or a file does not load, a line above it says so, and one click puts it into your request.
- **Point at what should change.** Select **Point**, click one or more places on the page or on a 3D model, and write what you want there. The agent gets the place, its text or the name of the part, and your words. It goes to the session that you choose, or starts a new one. This is a normal request and uses your plan.

### What one session has made

In **Sessions** and in the session details on **Running**, **Linked tasks** shows how many tasks the session belongs to. Open the list and choose a status beside a task to move it on its board without leaving the conversation. Select a task title to open its details. You can also link another task there, or point at one and remove its link. If Tasks is off in the project, the icon is dimmed and helps you set it up.

On the **Sessions** pages, the **Results** icon above a session shows only what this session has made or changed, right beside it. This also works for sessions in other windows and for earlier ones. The list has their code as well, which you can read with colors and line numbers, but not change.

- Select **Agent changes** to review files the session added, edited or deleted. Open a file to see added and removed lines when available. If the log records only a file name, Fledgent labels any comparison against the last commit. That comparison can include other people's edits.
- **All files** also includes outputs for which the client recorded no edit details. Fledgent reads from the session which files it wrote and which ones its commands and answers name. Only files that changed since the session began are listed. When several sessions work on the same files, a file can be listed in more than one.
- Click a file path in the terminal or conversation to open it in **Results**, even if the session only mentioned it. Absolute paths inside the project, local `file://` links and relative paths such as `docs/plan.md` work. A relative path starts in the project folder. If several files have the same name, include the folder. Use `./index.ts` for the one at the project root. A link such as `src/main.ts:42` jumps to that line.
- Click **Generated image** in a Codex terminal to see the picture. The session’s **Results** list also includes pictures saved in its own folder under `CODEX_HOME/generated_images`.
- When a linked file needs another viewer, such as a Word document or a STEP model, Fledgent opens it in its default app. To use the default app for a previewable file, select **Open with default app** beside its row or hold **Ctrl** (**⌘** on Mac) when you click its link. Only approved file types can open this way. Scripts that could run on opening stay in the built-in viewer.
- With **Side by side**, **Results** changes to the view with one session.
- Hidden project files stay private. Outside the project, only the session’s generated pictures are available.

## Learning from documents

Add Markdown, TXT or RST files, or whole folders, from the repo or anywhere on your computer. Fledgent only reads them. It looks for instructions and drafts short skills, each with its source lines, without calling a model.

- **When it reads:** when you ask, or by itself every hour, day or week while the computer is on. It reads only new and changed files.
- **What you get:** up to 6 drafts per reading, and up to 12 can wait for you. You can also pick one file and name a topic.

New drafts are on the **Documents** page, with the lines each one teaches. Choose which ones to test and which client answers, then select **Test and add skills**:

1. The client solves short tasks without and with each skill. That is 5 short questions per skill from your plan, and the page shows the number before you start.
2. You see how far each test is. You can use other pages meanwhile, or select **Stop**.
3. A skill that makes the answers better is added to the project by itself. One without a gain is left out, with its scores next to it.

You can still add a skill without a test, or in spite of its result, or dismiss it. Drafts you dismiss don't come back until their text changes.

Fledgent skips files over 1 MiB, hidden and generated folders, and repos inside a folder. It reads at most 200 files.

## Learning automatically

Turn on **Learn from sessions**, **Learn from documents** or both under your project on the **Map**. **Auto learn** at the top of a project has the same switches on every page, and so have the **Grown** page and the project's **Settings**. The project then writes, tests, publishes, updates and deletes what it learned without asking. Both are off until you turn them on. While it is on, the buttons for doing it yourself are out of the way: open **Advanced** in a row to use them.

Both work the same way: the project drafts a skill, a client you are signed in to tests it, and only a skill that helps is added. This includes skills the project already has but nobody has tested. If the test of one shows no gain, the project stops using it. You find it on the **Documents** page with its result, where **Add anyway** brings it back, and so does **Undo** on the **Learned** page. Skills you added yourself stay, whatever their test shows. Only when you edit their document later does the project look after them like its own. The card, the **Documents** page and the notifications show how far the tests are, and in **Sessions** you can read [each question and its answer](#what-fledgent-itself-asks).

**From files and folders.** Fledgent watches everything you added. A few seconds after you save a file, its skills follow:

| What changed | What the project does |
| --- | --- |
| A new file or section with instructions | Writes a skill, tests it, and adds it if it helps |
| The text of a section | Tests the new text, and updates its skill if it helps. If not, the old skill is deleted, because the document no longer says that |
| A section or file is gone, or you removed the source | Deletes its skill |

Skills you made about a topic of your own are never updated or deleted. When a drive is not connected, its skills stay. The tests use your plan: up to 12 skills a day with 5 short questions each, so about 60. More drafts wait for the next day. If the client does not answer, for example because its limit is reached, the tests stop and the project tries again within an hour. Fledgent leaves out lines with secrets, links or code, but it does not judge the instructions, so watch only documents you trust.

**From sessions.** Fledgent reads new sessions in the background:

- Rules you state are published, up to 20. When you later say the opposite, the new one replaces the old one. The same goes for a rule that an agent noted because you corrected it, and with **Learn from documents** for the rules in your documents.
- A rule that you published yourself always stays. One that says the opposite is **Left out**, and its row names the rule that it is against. **Publish instead** puts it in the place of the other one.
- When there are three new examples, a client you are signed in to tests a new skill. This uses your plan: up to 24 short questions, at most once a day. The project keeps the skill only if the answers are better with it.
- The skill is deleted when its check commands are no longer in `package.json`.

A project can hold 64 skills. At 12, Fledgent pauses new additions, including automatic ones. You can still update existing skills. A new skill that waits shows **Waits for your OK** in the list on **Grown**. Open it, or choose **See the choice** beside the switch for learning, to decide. A batch that would take you over 12 asks the same beside its button. A project that simply has 12 skills shows no warning. **With even one project at 13 skills, Fledgent 0.21.0 cannot list any project in the same home.** Update every copy before choosing **Allow more than 12 skills**. The choice applies to this project. If the count later returns to 12 or fewer, the warning applies again.

Fledgent learns up to 12 skills automatically, marked **auto** on **Grown**. Skills you add by hand leave those places free. When learning from documents, Fledgent reserves one place for a skill from sessions. The **Map** shows how many sections are waiting.

An explicit rule in a file you select with `fledgent resource RULES.md` can include backticks, links and braces. For example, write ``Rule: Run `npm test` before changing {project}.`` on one line. Keep it to 8–240 characters and leave out private information. Fledgent still filters out code and links when it looks for rules in sessions.

**Undo** takes you back up to ten steps. The first time the new app opens your home, it moves those steps into a separate table in `agents.db` for all readable projects. You do not need to save them. History stays in each project. You can share a home with 0.21.0 while projects stay within its 12-skill limit. If an older window has an outdated copy, reload the project before saving. That version can undo its own new changes. Use the newer app to reach earlier steps and to include changes saved by either version.

The background process runs while the computer is on, and starts again when you open Fledgent.

## Working with agents

**Sessions** in the main menu has the sessions of all your projects. Each one is the real client in a terminal, so everything works as you know it: typing, menus, approval prompts, pasting text and pictures. Shift+Enter starts a new line.

- **Start one** with **New session**, with the plus beside the search field of a project, or with **Run agent**. Choose the project first. Search by name or folder and use the palette beside a project to customize its icon. The team and preferred client follow your project choice. Search **Agent** by name or role. The selected client shows its name beside its logo. Hover over another logo to see its name. When four or more clients are available, open the client menu to see them all. Type the first task, leave it empty to start an open chat, or select **Continue last**. Changing projects keeps your own text and attachments and removes any handoff from the previous project. Paste screenshots and other files into the dialog, or add them with **Attach files**: up to 10, with 20 MB in total. The agent gets copies in the temporary folder of your computer, which Fledgent deletes after 30 days.
- **Set a default client** under **Project settings → Run defaults**. Select the client, and it is saved at once. A new session with **Main** starts with that client. If it is unavailable, Fledgent temporarily selects a client that can start. Choosing a different client in **New session** affects only that run.
- **Choose a model and reasoning effort.** Under **Project settings → Run defaults**, every client has its own row for both, also those that are not the default. The session starts with the choices in the row of its client. Open **Model and effort** beside **Client** to change either field for this run. You can close the controls without losing your selection. Select **Reset model and effort** to restore the saved choices, or **Client default** to let the client decide. To clear a saved choice, select **Client default** in project settings. The **Model and effort** button above an ended session lets you change these choices before continuing it.
- **Find another model.** Suggestions include models used in this project and the local Codex model list when available. Choose **Other model…** to enter an ID your account can use. OpenCode needs a `provider/model` ID to choose an effort variant. Available levels depend on the model and provider. When continuing an OpenCode conversation with a chosen model, send the first message after the session opens so the client has time to load that model.
- **See who needs you.** The list has those that need you at the top, then those that work, then those that are ready. It shows what each agent does now: its current step, that it waits for your answer, or that it has finished. On other pages you get a notification, and a click opens the right terminal. OpenCode and Codex tell less about themselves than Claude Code, so some of their sessions only say that they run.
- **Answer a question.** Choose an option or type your own reply beside the terminal, then select **Answer**. In a narrow window the choices appear below the terminal. In **Side by side**, select the question to open its session. Your draft follows you between **Sessions** and **Running**. For a session in **Other windows**, answer in its original window.
- **Go to the project** with the folder icon above the terminal.
- **See what a session has made.** The **Results** icon above it, a page with a check mark, shows how many files that is, and opens them on its right: pages, pictures, videos, sounds, texts and code. Select one to see it there. Drag the left edge of the panel to make it wider. File names in the text can be clicked, too, and `app.ts:42` opens at line 42. See [What one session has made](#what-one-session-has-made).
- **Look back.** The page of all projects shows only what goes on. **Show finished sessions** at the end of the list opens the rest, day by day. Select the name of a part or a day to collapse it, and Fledgent remembers that.
- **Find a session or a chat** with the search field above the list. It shows the sessions whose name, request, branch or project fits, and below them the conversations in which it was said, also those that ended long ago. All words have to be there, in any order, and accents do not matter: `dang nhap` also finds `Đăng nhập`. Select a line that was found to open the conversation at that place. Nothing leaves your computer for this.
- **Jump to a message.** Blue marks on the right show your requests, and green marks show the agent’s answers. The longer mark shows your current position. Hover over a mark to preview the message. The newest message is at the bottom. Click a mark to go there. You can also focus a mark, move with ↑ and ↓, and press Enter. In a running session, choose **Back to the terminal** to resume typing.
- **Search the conversation** with the magnifying glass, Ctrl+Shift+F or ⌘F on Mac. Type a word, then choose **You** for your requests or **Answers** for the agent’s replies. With **All** selected, use the wrench to include tool calls and results. Press Enter for older matches and Shift+Enter for newer ones.
- **Work with one or with all.** **One** shows a session beside the list. **Side by side** shows all running sessions at once, and you type in the one you select.
- **See what they started.** A line connects each session in the list to its sub-agents, workflows, background commands, monitors, timers and MCP servers, and a workflow to its agents. Select a sub-agent to read its conversation, or a command to follow its output while it runs. With **Side by side** you can also show all sub-agents or all background commands at once. A session or sub-agent that works in a linked worktree shows the branch of it. You only watch them here. The name of their session stands above them and leads back to it, for example to tell a sub-agent something.
- **Keys:** Ctrl+Shift+↓ and Ctrl+Shift+↑ go to the next and the previous session. Ctrl+Shift+F finds something in the conversation. F6 moves between the terminal and the list. All other keys go to the agent.
- **Closing Fledgent does not stop them.** Open it again, and each session is there as you left it, with up to 10,000 rows above it to scroll back. The conversation itself is always complete. A session that nobody looks at and that is quiet for 12 hours ends by itself. All of them end when you shut down the computer. MCP servers with a saved key work in a session only while Fledgent stays open.
- **End and continue.** The button at the top right of a terminal ends the session and the programs it has started. An ended session stays in the list for 7 days, and you can still read its conversation. **Continue session** goes on with the same conversation in a new terminal, if the client has saved it. **Remove from list** only removes it here, the client keeps its history.

To use your own terminal, open **Other ways to start** in the same dialog. The copied command includes any changes for this run. With `fledgent run`, use `--model ID` and `--effort LEVEL` to override the project's choices. Omit a flag to inherit its saved value, or pass `--model=` or `--effort=` to let the client decide for that run.

### The sessions of one project

The **Sessions** tab of a project works the same way, with only the sessions of that project, and all of them:

- **What goes on is at the top:** first **Needs you**, then **Working**, then **Ready**. Of many quiet sessions you see the newest, and a line below them opens the rest. [What Fledgent itself asks](#what-fledgent-itself-asks) for this project is there, too.
- **Other windows** is a tab above the list. It is there while sessions of this project run in your own terminal, in an editor or in another app. See [Bring in sessions from other places](#bring-in-sessions-from-other-places).
- **Finished sessions** appear in both tabs, including sessions you ran outside Fledgent. The three most recent days with sessions start open. Empty days are skipped and older days start collapsed. After a month, sessions are grouped by month. Each group shows up to 10 rows at first. Select **Show more** to see the next 10. Repeated requests share a row. Select its number to see each session. Select a session to read it or **Continue session** to resume it.

The number on the tab counts the sessions that run, in Fledgent and in other windows. It turns orange when one needs you. Select the name of a part to collapse it. The search field looks only through the sessions of this project.

#### Filter the sessions

The filter button beside the search field is on the page of all sessions and in each project. Choose one of each kind, and the list shows the sessions that fit all of them:

- **Project**, on the page of all sessions.
- **Who**, when the project has a team: a member, or **Main** for the sessions that belong to no member. On the page of all sessions, choose the project first.
- **Client**.
- **Status**: **Needs you**, **Working**, **Ready** or **Finished**.
- **Last active**: today, the last 7 or 30 days, or older. A session that works or waits for you counts as active now.

What you chose stands above the list. Click it to take it back. The search looks only through the sessions that fit. A filter ends when you leave the page, and a part of it ends when you open a session that it would hide.

To see only the sessions of one team member, you can also open **Team**. The card and the panel of the member have the latest ones. Click one to open it, or **All 100 sessions** to see the whole list in **Sessions**.

### Tasks and runs

Tick **Tasks** in the last step of [adding a project](#adding-a-project), and they go where its other files are. For an existing project, click the dimmed **Tasks** icon in the header, choose the **Task folder** and select **Turn on Tasks**. The board opens at once. The same switch and folder are in **Project settings**, where a change saves immediately.

- **In this project** puts each task in a Markdown file such as `.tasks/t-001.md`. You decide what to commit. Review the file first, since it can include linked session titles and IDs.
- **In this project, not in source control** keeps tasks, board settings and images in the same `.tasks/` folder. Agents can still edit the files. Open the menu to see whether Fledgent can verify the exclusion.
- **Managed by Fledgent** keeps files outside the project in Fledgent’s data folder under `tasks/<project-key>/`.
- **Choose another folder** opens the desktop folder picker. Choose a separate folder for each project.

**In this project, not in source control** works with the system that your project is in. Fledgent adds a rule, and the system itself has to confirm it before the choice is saved. If your project is in two systems, both get a rule.

| Your project is in | The rule is in | What you need |
| --- | --- | --- |
| Git, Jujutsu | `.tasks/.gitignore` | Nothing |
| Mercurial, darcs | The folder of the system (`.hg`, `_darcs`), which is never shared | Its command line program |
| Fossil | The settings of this repository | Its command line program, and no shared `.fossil-settings/ignore-glob` |
| Perforce | `.tasks/.p4ignore` | `p4`, version 2023.2 or later |
| SVN, Breezy | Your own settings. It counts for all your projects with this system, so Fledgent asks first | Its command line program |
| TFVC, Unity Version Control | `.tasks/.tfignore`, `ignore.conf`. The second can be shared, so Fledgent asks first | Its command line program. These two were never tried with a real project |

The menu says what each system needs. Another system, or files in `.tasks/` that are followed already, make the option unavailable. Choose **Managed by Fledgent** then.

A project that has a place for its other files suggests the same one for its tasks. Turning Tasks off or choosing a different folder keeps the rule while there are tasks in `.tasks/`. Selecting **In this project** again removes only what Fledgent added.

Fledgent checks again before writing tasks or adding images. Changing folders leaves existing files in place.

Each new session receives the task folder path. Agents can search, read and edit Markdown files there with their usual file tools and permissions. Project searches often skip hidden or ignored folders. To search the tasks directly, use a command such as `rg --hidden --no-ignore -g 't-*.md' 'release' .tasks/`. A client restricted to the project may need permission to access a private or custom folder.

Switching folders changes which files you see. It leaves the old files in place. Turning Tasks off dims its icon in the header and keeps the files. Turning it back on restores the same folder.

**No status** holds tasks without a status. Choose **Add column** on the board or in a task's status menu. Drag a card within a column to reorder it or to another column to change its status. The highlighted space shows where the card will land. Press **Esc** to cancel a drag. Status headers stay visible as you scroll in **Board** and **List**. Drag a column header to reorder it. **No status** stays first. Use the **…** menu on any other column to rename, move or remove it. Removing a column moves its tasks to **No status**. **Counts as** determines whether tasks are ready, in progress or done. Only completed tasks unblock dependent work. Fledgent saves the column layout and card order in `fledgent-board.md` in the task folder after the first customization.

To delete a task, point at its card on the board or in the list and select the trash button. The same button is at the top of its details. Fledgent asks first. The file moves to the trash of your computer, together with pasted images that no other task shows. Links to it in other tasks are removed. Child tasks, sessions and handoffs stay.

A question on a task card takes you to the session that asked it. Choose **Needs you** in the filter to find tasks waiting for an answer. If a client supplies a question or an approval form, it opens in **Running**. If the client only signals that it is waiting, the conversation opens directly.

On the board or list, **Review** appears when an unfinished task has no blockers and all its open sessions are resting in Fledgent. Use the **Ready for review** filter to find these tasks. Select **Review** to open the task’s **Results** tab. Choose a session to see its files and agent changes, or use **Open run** to return to the conversation. You can also open **Results** from any task with linked runs. Reviewing leaves the task in its current column.

When you resume a session linked to completed tasks, choose **Reopen** to move them back to work. You can choose a different column for each task, including its current column to leave it done. **Keep done** dismisses the prompt without changing any task. Reopening keeps earlier runs in the task history.

When you end the last open session of an unfinished task, Fledgent offers to update the status. Choose a column and **Save**, or select **Keep current status**. If the session was the last one for several tasks, you can update them together.

When you move a task to **Done** or a custom column that counts as done, Fledgent checks its linked sessions. If they are all resting in Fledgent, review the list and choose **End and mark done**. Cancel to keep both the sessions and the task as they are. Saved conversations and task links stay available. Finish any work still running, answer pending questions and end sessions in other windows before completing the task.

Click **Unassigned** or the names on a task card or list row. Check any combination of yourself, clients and team members. Uncheck a name to remove it or choose **Unassigned** to clear everyone.

**New run** suggests the first assigned team member and their preferred client, or the first assigned client if the member has no preference. You can change either choice. Switching back to **Main** restores the project’s preferred client. Starting a run adds the chosen member to the task. If you run as **Main**, it adds the client instead. Everyone already assigned stays on the task. Linking an existing session leaves the assignees unchanged.

Choose **Add tag** to reuse a tag or type a new one. Press **Enter** or comma to add another. Click a tag name to choose one of 18 colors for the whole board. For a custom color, use the eyedropper button or enter a six-digit hex code and press **Enter** or click the checkmark. Use **×** to remove it from the current task.

Choose **Lowest**, **Low**, **Medium**, **High** or **Urgent** for priority. The **High priority** filter includes urgent tasks.

Open a card on **Board** or **List** and type directly in the title, description or checklist. Changes save automatically. **Escape** restores the field you are editing. **Markdown** shows the file. If another program changes it during an edit, copy your changes before reloading.

Press **Enter** in the title to start the description. Use Markdown as you type, including `## ` for a heading, `- ` or `1. ` for lists, `> ` for a quote and backticks for code. Select text and use **Ctrl+B** for bold, **Ctrl+I** for italics, **Ctrl+E** for code, **Ctrl+Shift+S** for strikethrough or **Ctrl+K** for a link. On a Mac use **Command** in place of **Ctrl**.

Write the description in Markdown. It turns into headings, lists, checklists, quotes, code and tables as you type, on every line, and the file keeps it as Markdown. Pasted Markdown works too. For a table, type a line such as `| Page | State |`, then `| --- | --- |`, and press **Enter**. **Tab** goes to the next cell and adds a row at the end. **Enter** goes one row down and leaves the table from an empty last row. Press **Backspace** right after a change to get back what you typed.

Select text to see its styles: bold, italic, strikethrough, code, link, three headings, lists, checklist and quote. Point at one for its shortcut, or press **Alt+F10** and use the arrow keys. Choose a style again to remove it. **Esc** closes the styles.

Paste an image into the description or a checklist step with **Ctrl+V** (**Command+V** on a Mac), such as a screenshot or a file that you copied. To choose files, point at the description and select the image icon above it. In a browser, you can also drop them into the text. PNG, JPEG, GIF and WebP work, up to 10 MB each. Click an image to see it in full size. Point at it and select **×** to take it out, or press **Backspace** right after it. Fledgent saves each one in `images/` beside the task file, and the Markdown names it, for example `![Image](images/t-007-3f9a2c1b.png)`. A new task saves its images when you create it. When you take an image out of a task, or remove the step it is in, Fledgent deletes its file too. Undo brings back both as long as the window stays open. The file stays while another task in the folder shows the same image. If you edit the Markdown file in another program, no image is deleted. Images from the web are shown by their name and never loaded.

A new run gets the images too. Both project options include relative image paths in the first message. Other folders send images as attachments. You can remove them there before you start.

Type **@** in the description or a checklist step to find a project file, folder, session, memory, task or skill. Type a folder name or a path such as `@src/pages/`. Selecting a saved folder mention expands it in **Files**. Choose a category or keep typing to narrow the results. Use the arrow keys and **Enter** to insert a mention. Click the mention in a saved task to open the item. The Markdown file includes the label and target, so review them before sharing. Mentioning a task does not create a dependency.

Choose **Add child task** in **Details** or **Manage**, or use the shortcut on a board or list card. Type a title and press **Enter** to save. Keep typing to add siblings. **Escape** closes the field. Children start with **No status** unless you choose a column. Each child stores its parent filename in `x-fledgent-parent` in its own Markdown file. A child does not block its parent.

Choose **Link child task** beside **Add child task** to attach an existing task. The picker opens with **Parent of** selected. You can also open **Link task** from either side. Choose **Parent of** to select a child or **Child of** to select a parent. For dependencies and other links, choose **Needs**, **Blocks** or **Related to**. Search by title, number, owner or tag. The status filter shows how many results are in each column. Click a row or use the arrow keys and **Enter**. **Map** shows all tasks when none is selected. Linked tasks have a card each, with lines from a parent or a prerequisite on the left to what follows on the right. Dashed lines mark related tasks. Tasks without links share a card for each status. Search and **Filter** work here too. Select a task to see its own map with its parent, children, prerequisites, dependent tasks, related tasks and runs. There, select a linked task to bring it into focus or a run to open it in **Manage**. Closing **Details** keeps the same task on the map. **All tasks** or **Esc** brings back the whole map. Drag a card to rearrange the map or use **Show all** to fit it in the window. Select **Task file** in **Details** to see the Markdown.

Use **Link run** to find an existing session by name, member or ID. Sessions that are working come first, then those that need you. Choose **Newest first** or **Oldest first** for the order of time alone. Select **Other windows** to see sessions running outside Fledgent. You can combine it with **In Fledgent** and **Earlier sessions**. Clear the last selection to see all sources again. Filter by client, date and status, then switch between **All**, **Linked** and **Unlinked**.

Choose **New run** to review a first message and choose a client. A task can have several runs. In **Manage**, select a run to use its existing terminal. You can reply there while the terminal is running in Fledgent. A saved conversation opens in the session viewer.

Use the link icon beside a checklist step to choose a session. Choosing another project session also links its run to the task. In **Manage**, select a run and choose **Link steps** to assign several steps to its session. Each step can point to one session. Click its name to open it or use the arrow to change or remove the link. Checking off a step keeps the link. In the session, open **Linked tasks** to check or uncheck steps assigned to that conversation and shared steps that have no assignment. A link icon identifies the steps assigned to this session. Checking the final step leaves the task status up to you.

Everything you add to a task can be taken off again. In **Details** and **Manage**, the broken link icon beside a run, child task, parent or linked task removes only the link. On the map, point at a row to see it. The session keeps running and the other task keeps its file. **Undo last edit** brings the link back for five seconds. Each run of a session has its own link, and a checklist step keeps its session until you choose **Unlink session** there. **Remove from task** takes off a handoff but keeps the summary in the store. Tags, assignees and steps are removed where you added them, and a mention with **Backspace**.

[See the task board](assets/tasks-board.png) · [See two runs and their handoffs in Manage](assets/tasks-manage.png)

You can also edit a task in a text editor. Give each file a unique name such as `t-007.md`. Keep that filename when renaming the task so its links still work. The YAML header identifies a task and the Markdown body holds the description and checklist.

```markdown
---
type: task
title: Show which projects need a reply
tags: [Sessions, UI]
x-fledgent-assignees: [You, codex]
x-fledgent-status: in-progress
x-fledgent-priority: high
---

Open the waiting session when someone clicks its badge.

## Checklist

- [x] Group waiting sessions
- [ ] Verify the count
```

Use `todo`, `in-progress` or `done` for status and `low`, `medium` or `high` for priority. Leave the generated session and run fields intact. Fledgent reports unreadable task files and leaves them untouched.

### Handing work to another session

Choose **Handoff** in a session to read its handoff at once. When the client has compacted the conversation, the summary is there by itself. Below the text you can do this:

- **Add handoff to this run** gives the run the summary of another session. Take one from the handoff store or draft one from another run. It gets a tab beside **This session**, and **Remove from run** takes it off again.
- **Link to task** says what the session works on. The task then stands beside the name of the session, with a button to unlink it. If Tasks is off, you set it up on the way.
- **Regenerate** writes a new text from the latest messages. If there is none yet, choose **Generate handoff**. The new text appears in the same place, and **Save handoff** keeps it.
- **Hand off** starts a new run that continues from it.

You can also expand **Conversation compacted** in the conversation. Linked tasks show the summary under **Handoffs**. Open **Sessions → Handoffs** to search the project’s summaries, even with Tasks off.

Codex encrypts its own summary, but keeps your requests, its answers and what it was doing beside it. Fledgent makes the handoff from these.

Reading a **Latest compact** preview leaves it in the session. Saving an edit, linking the handoff or starting a new run from it keeps a local Markdown copy. If there’s no readable summary or you want to include more recent messages, choose **Generate handoff** or **Regenerate** in the session, or **Generate from a run** in **Handoffs**. Review the draft, remove private details and add any missing decisions or next steps. You can also write the note yourself.

A session has one current file under `handoffs/<project-key>/<client>-<session-id>.md` in Fledgent’s data folder. Once you save a handoff, a newer readable client summary replaces its text, including manual edits. Task and run links stay in place. An empty or unreadable summary leaves the note alone.

- In **Handoffs**, use **All**, **Automatic** or **Saved** to choose which summaries to show. Filter by client, date or task link and sort by newest or oldest. Search looks inside summaries as well as session names and linked tasks. **All handoffs** returns to the same filters and scroll position.
- Choose a session name to reopen the source. Choose the excerpt to read **Preview** with formatted headings, quotes, lists and code. In a longer note, use **Jump to section** to move between headings.
- **Summary** shows the original text, including any client instructions hidden in Preview. **Markdown** shows the full file with its session and task metadata. Choosing a saved filename opens Markdown directly.
- Choose **Edit** to change the summary in place. You can switch to **Preview** to check the draft and back to **Summary** to keep editing. **Save** keeps a local copy. **Cancel** leaves the original untouched.
- In **New session** or **New run**, **Choose a handoff** adds one summary to the first message. Pick it from the **Handoff store** or use **Generate from a run**. You can read it before choosing, edit the message, switch handoffs or remove it. If the combined message exceeds 8,000 characters, Fledgent sends the summary as a temporary Markdown attachment. Changing projects clears the selection. In **Agent**, **Main** is the default project agent.
- In **New task**, **Choose a handoff** links the private summary when you create the task. The task file stays free of the summary text.
- In a task, choose **Hand off**. **Handoff store** has every summary of the project, with those of this task first. **Generate from a run** drafts one from any session. Either way, **Hand off** opens a new run with the task and the summary in its first message, and links the summary to the task. To keep one with the task without starting a run, use **Add to task** or **Save handoff**. **Copy into file** publishes a snapshot into the task Markdown, which can be shared through Git.
- Choose **Hand off** beside a note on a task or in the store. Check the first message and select a client. Launching from the store includes a task when exactly one linked task is eligible. Launch from a task to choose it explicitly.
- For an existing run, choose **Handoff → Add handoff to this run**. This saves a reference and shows the text. Use **Copy summary** and paste it into the terminal when you are ready. Linking a file never sends a message.

### Messages between sessions

An agent in one session can write to another session of the same project, also when that one runs in another client. You no longer copy text from one terminal to the other.

It is off at first. Turn it on for a project under **Features → Messages between sessions**, or with the card **Message each other** while you add the project. Sessions that you open from then on know how to do it. You can also tell one: “Ask the session that builds the page which fields it needs.”

- **Only sessions that are open in Fledgent take part.** Those in a terminal of your own can neither send nor get messages, and an agent that tries is told so.
- **A message waits for the right moment.** It goes in when the other session is free, and then starts a turn there. While that session works or asks you something, it waits. It never answers a question or an approval. Where a message has to be typed, it also waits until you have sent or removed what you began to write.
- **It is not your word.** The other agent reads who wrote it, that you did not, and that it gives no permission. Fledgent learns no rule from it. A text with a password or key is not sent.
- **You see all of them.** Above the terminal, one line shows the newest message and leads to the other session. Open it for the others, and to delete one that waits. An agent of your team stands there with its picture and name, before the session that it works in. **Show messages** on **Features** has all conversations of the project.
- **One click leads to the place.** The name at the top of a conversation opens that session, also when it has ended. On a message stand both sessions: the first opens where the message was sent, and the second where it arrived. One that has not arrived yet opens the other session as it is now. Above the terminal, every message leads to its place in the other session.
- **A session that has ended gets nothing.** The sender is told so, and **Continue that session** opens it again with the message. Fledgent never does that by itself.
- **Each message uses your plan,** because it starts a turn. There is no limit at first. With **Limit** on the page of the messages, a session can send 5, 10, 20 or 50. Then it waits until you write to it or click **Allow more**.
- **One click stops all of them:** the switch, or the button in the line above the terminal. What waits is not delivered any more.

Agents use two commands for it, `sessions` and `send`, see [Command line](CLI.md). If the sandbox of a client holds them back, the agent is told to ask you whether it may run them outside of it.

### Add a team member

In **Team**, choose **Browse roles** for your first member or **Add member** for an existing team. In **Roles**, search by role, name or skill. Select a role to preview the member and their skills, or choose **Start from scratch** for a blank profile. Click **Add member** to confirm. Searching and previewing run locally without starting an AI session.

### What a member remembers

A member writes down what it learns without being asked: when you correct it, confirm a way of working, or tell it what it needs again in its role. It knows that in its next session, whichever client it works with. Open the member and its **Memory** to choose where that goes:

| | Notes of its own | Notes of the project |
| --- | --- | --- |
| **Off** | None | Does not know them |
| **Private** | Reads and writes | Does not know them |
| **Private, reads project** | Reads and writes | Only reads |
| **Project** | None | Reads and writes |

New members start with **Private, reads project**. No other member reads the notes of its own. **Private** is good for a second reviewer who should look without knowing the story, and **Project** for somebody whose lessons everybody needs. Fledgent checks this each time a member writes something, so a member never changes what it may only read.

- **Nothing gets lost when you change it.** A member with **Off** or **Project** keeps its earlier notes, but does not use them. They are back as soon as you choose one of the other two. A session that is open gets its new rights at once, and Claude Code the right folder with its next session.
- **It works the same in Claude Code, Codex and OpenCode,** with the same files, and none of them asks you before each note.
- **What it needs.** The notes of the project need [One memory for all clients](#one-memory-for-all-clients). In Codex and OpenCode, a member needs one of the two optimizations under **Features** for its memory. If something is off, the panel says so and has a button that turns it on.

- **It is a graph.** Each note of its own holds one fact and links to others that belong to it, also to notes of the project. What a session writes meanwhile appears by itself.
- **It grows in the way of Claude Code.** Claude Code keeps the memory of a member as it keeps its own: it writes a note, links it, puts it on the list and corrects it later. It gets a folder for this member, and only for this session, so your settings stay as they are. If you have turned off its memory, Fledgent keeps the notes instead. Codex and OpenCode have a small tool of Fledgent for that. The notes are the same for all of them.
- **See it in Memory.** **Show in Memory** in the panel of a member opens the [Memory](#memory) tab of the project with only its notes. The line above the list says how this member remembers, and **Open in Team** leads back. If it has no notes of its own yet, it says so, and how many notes of the project it reads.
- **Choose one or more.** **Members**, above the graph, opens the whole team. Search for a name and check as many as you like, or **All**. The first entry has the name of the project and stands for the notes of the project. A click on a figure on the graph shows only that one.
- **Tell it something.** While only one member is shown, what you write in the field below the graph is a note of its own.
- **Share it, or make more of it.** Only you can give a note of one member to all of them. Open the note and choose **Share with the project**. The button beside it makes a rule of the note, or locks a tool for this member.

### Create a member with AI

In **Team**, choose **Create with AI** for your first member or open **Add member → Create with AI**. Describe the member in the chat. For example, “Create a reviewer named Sage with a blue cap. Always list risks first. Use read-only MCP tools and remember we release on Fridays.”

Review the preview and ask for changes, such as “Give Sage the review-by-weight skill and keep its memory private.” You can edit the preview directly. Click the portrait to change clothes, accessories or expressions. The avatar keeps the project’s character and base color.

- Your first message starts a client session in this project. Use **Add files** to point the client to project files. Leaving the chat stops its terminal. Reading the chat again leaves the terminal closed. Send a follow-up or click the terminal icon in the top right to resume the saved session. The icon opens the same panel as the one beside a live reply, where you can inspect the session or respond to approval prompts.
- While the client is working, **Send** changes to **Stop**. You can type your next request while you wait. **Stop** interrupts the current reply and keeps your unsent text and session ready for the next message.
- Only the setup session gets tools to read the draft, list choices and propose changes. Saving the profile revokes those tools. The client keeps its usual project tools. Drafts and proposed notes can appear in the session, so include only information you want the client to receive.
- Choose from enabled MCP servers, project skills and built-in procedures, or describe a private skill. You can also set permissions per server and lock individual tools. **All tools** requires confirmation. Setup leaves project settings unchanged.
- Click **Add member** to save the profile and its private notes. Use **Undo** in the confirmation to remove the new member. **Try again** retries any notes that could not be saved.
- To continue a saved creation or update chat, open it and describe the change, such as “Flag overdue tasks first.” The chat remembers the member. You can leave out `@Sage`. Each new draft starts from the member’s current profile and leaves out existing private notes. Review the changes and click **Update member** to save them.
- To start a separate update chat, click **Update with AI** in the top right of a member’s profile. Their name is already filled in. You can also type `@` in **Create with AI**. Choosing a different member in a saved chat starts a separate conversation when you send.

### Chat with your team

Open **Team → Chats**, choose who should respond and press **Enter** to send. **Shift + Enter** starts a new line. The first message opens an interactive project terminal for each selected member, just like **Run agent**. Each member keeps one client session for this chat. **New chat** starts a separate conversation.

Fledgent keeps Team files under `teams/<project-id>/` in its private data folder (`~/.fledgent` by default, or `FLEDGENT_HOME`). Each `agents/agent-<member-id>.json` stores one profile. Each `chats/chat-<chat-id>.json` stores the messages and a link to each participant’s profile, client and session ID. Renaming a member keeps these links intact. Edit profiles through Team so the permission checks and file records stay in sync.

- **Everyone** sends directly to all available members at once. Press **Enter** to send each message and keep typing, even while earlier messages are being saved or answered. Each message appears separately and goes to the same session for each recipient. Their client decides whether to use the new input during the current reply or in the next turn. If a terminal needs permission, resolve the prompt there before delivery to that member can continue.
- In a group, members can call `not_related_to_me` when the question is outside their role or someone else has covered it. This interrupts only that member’s reply, keeps their session open and counts a pass without adding a message. The tool cannot skip a direct question. Reading the question and calling the tool still use tokens. Replies never start another turn on their own.
- Type **@** and part of a name. Use the arrow keys and **Enter** to choose, then finish your message and press **Enter** to send. You can also click a portrait or use **Reply**. Only the selected members receive your message. Fledgent keeps that exchange out of other members’ prompts and shared replies. The conversation remains visible to you in this chat. Start a new chat for a fresh session.
- Open **Chat details** for **Sum up**, which asks one member for a summary, or **Let them discuss**, which gives the members who answered another turn. Both actions show how many members will receive the message. Use a reply’s **…** menu to make a task.
- Members work in the project folder. They have their usual tools, skills, MCP settings and permissions, including permission to edit files where allowed. **Add files** points them to the selected paths.
- Watch each reply grow in chat and under **From teammates** in the other recipients’ terminals. How soon text appears depends on the client. Tool calls and their results stay in the member’s own session. Select **From teammates** to expand recent replies.
- Members can read shared replies as they arrive with `freehand team` or the session’s `team` command. Your next group message also carries a short excerpt of new, completed replies for each recipient. Each excerpt is sent once and uses input tokens. Direct messages to one person stay out of these updates. **Sum up** and **Let them discuss** include recent replies from shared exchanges.
- Click a name in the shared typing bubble, an approval prompt, or the terminal icon beside a reply’s timestamp to open that member’s terminal beside the chat. You can also pick a session in **Chat details**. Respond to prompts directly in the terminal. Closing the panel keeps your draft and leaves the session running. **Open in Sessions** keeps the chat running until you leave Sessions.
- Leave a chat and members keep working in the background. Fledgent saves their replies and closes the chat’s terminals when everyone finishes. Return before then to keep the terminals open or respond to an approval prompt. **Stop** interrupts the current turn immediately.
- Reading a finished chat starts nothing. Your next message resumes the selected members’ saved client sessions when available. For older chats without a session ID, Fledgent can use each member’s recent exchanges to start a session. Deleting a chat closes the terminals it owns. Existing project edits remain.

### What Fledgent itself asks

Some work needs a client that you are signed in to, for example testing a skill or comparing memories. Fledgent then gives your client a few questions, and nothing about that is hidden. Such a run stands among the sessions of its project, in **Sessions** and on the **Running** page, also when the project has started it by itself. The word **Fledgent** in its line says who has asked.

- **Read along.** Select the run to see its questions and, beside them, the exact text that was sent and the answer that came back. Without a choice, you follow the newest question.
- **Stop it** at any time with **Stop**. The client ends at once, and nothing of your project changes.
- **Look again later.** Of each kind of work, the last run of a project stays in the list for up to 7 days. **Remove from list** deletes it at once.

You cannot type into the run viewer. Skill tests and memory comparisons ask each question separately in an empty folder without tools. Team chats open interactive project terminals. Older recorded answers are still available in their original viewer. Work outside your projects appears under **Whole computer**.

### Bring in sessions from other places

Sessions that you started elsewhere, such as in your own terminal or in VS Code, are listed in the tab **Other windows** while they run. Select one to read along. It looks like a session in Fledgent and follows the original while that goes on, but its message field is locked until you bring the session in. Fledgent draws this view from the saved conversation, so menus and approval prompts of the other window are not in it. What such a session started hangs on a line below it as well, and you can read it the same way.

- **Move one** with **Move here**, or all of them with **Bring all here**. Fledgent closes the session in the other window and goes on with the same conversation here. A session that is still working comes over when it is done, unless you choose **Stop it and move now**. Commands that it still runs in the background end when it moves.
- **When an app keeps the session open,** as an editor does, Fledgent goes on with a copy, and the original stays as it is. While the copy runs, the original is marked **Goes on here** and opens the same copy, so there is never a second one.
- **Continue older ones** with **Bring in sessions**. It lists all sessions of your clients on this computer, also thousands of them. Search by title, request or folder. If the folder of a session is not one of your projects yet, Fledgent adds it. If the folder holds several of your projects, you choose which one goes on.

### Deleting a project

Open the **…** menu on the card of a project under **Projects** and choose **Delete project**. Fledgent asks first and tells you what goes:

- **Goes:** what Fledgent keeps about the project, which is its settings, its history and what it has learned without sharing it, and the profile files it wrote into the folder, unless you edited them or they are shared. The instructions, rules and skills that Fledgent managed stay in `~/.fledgent/removed/` for 30 days. Its sessions and its website that run in Fledgent end.
- **Stays:** the folder with all your files, also its `.fledgent/`, and the conversations that your clients saved. If you add the folder again, the project can learn from them again.

While Fledgent works on a project, for example while it tests a skill, stop that first.

## What is running

The **Running** page is a live map of everything that runs in the project's folder, also when you started it outside Fledgent. It reads from left to right:

- **Project and apps.** The project connects to each app that hosts a session. Select an app to trace its sessions across worktrees. Select it again or press **Esc** to release the highlight.
- **Sessions.** Sessions are grouped by checkout. A session can be working, waiting for you, resting or showing unknown activity. You see its current step, its activity in the last ten minutes, how complex its work is, its tokens, and the processor time and memory it takes.
- **What a session started.** Sub-agents, workflows with their phases, background commands with their last line of output, monitors, timers, MCP servers and the files it has changed. A line connects each one to its session.
- **What Fledgent itself asks,** such as the test of a skill. It looks like a session with the name **Fledgent**. Questions that are open at the same time hang on lines beside it. See [What Fledgent itself asks](#what-fledgent-itself-asks).
- **Source control.** What is changed, committed and pushed in the folder of the project and in each worktree. A conflict, or a merge that was not finished, is orange. See [Source control](#source-control).
- **Containers.** The Docker containers that belong to the project, with their state, their port and how long they have been running. One that has ended with an error comes first. See [Containers](#containers).
- **CI runs.** What GitHub runs for the branches of the project, and how the last run ended. One that has failed or needs your approval comes first. See [CI runs](#ci-runs).
- **Used by this project.** Services that the project is connected to and that other projects can use too, such as a database or a local model. See [Services](#services).
- **Not started by an agent.** Other programs that run in the folder, such as a dev server from your terminal, programs that an ended session left behind, and helpers of your code editor.

Use **Search map** at the top right or press **Ctrl+F** (**⌘ F** on macOS). The current match has a bright outline. Related nodes and their connections stay lit while the rest of the map fades. Press **Enter** for the next match, **Shift+Enter** for the previous one, or **Esc** in the field to clear the search.

Type words in any order or narrow the search with fields. Try `app:wu file:projects.ts` to find a changed file in a session hosted by Wu, `state:waiting` to see who needs an answer, or `port:5173` to locate a server. You can also search by `branch:`, `build:`, `client:`, `command:`, `container:`, `mcp:`, `member:`, `model:`, `path:`, `pid:`, `program:`, `service:`, `session:` and `task:`. The search includes folded rows, recent steps and the latest command output.

Plain words also search messages in active sessions and their active sub-agents. For example, `wu` shows mentions of Wu in conversations first. The Wu app is a separate match. From its popover you can jump back to the matching conversations. Use `message:wu` for conversations alone or `tools:wu` to include tool inputs and outputs. Combine a filter with a message search, such as `app:fledgent message:wu`. The number in the search field counts matching boxes. The popover highlights what matched in the selected box. Its arrows browse the 20 most recent matches in that conversation, newest first. Choose **View in conversation** to jump to the highlighted entry. Use **Sessions** to include past sessions.

Select a session, task or file group to open its details beside the map.

- **A session** has two tabs. **Details** has its last steps, its changed files, how complex it is and why, and every program that belongs to it. **Conversation** shows the live conversation in read-only mode. At the bottom of either tab, choose **Handoff** to pass on the work or **Open in Sessions** to go to the project’s **Sessions** tab. A session running in another window stays there.
- **A command or a server** can be stopped. If a browser can open it, you see its page in the panel and can open it in your browser.
- **Changed files** are sorted by folder, and the same small change in many files is one line. Select a file to scroll through the changes. In the project folder, large text files load as you scroll. Select **Preview** to see an HTML page as it looks in a browser. Pictures and videos open in the panel. When available, **Open** uses your default app for the file.

**Complexity** compares a session with the last ones in the same project: requests, thinking, working time, tokens, changed files, sub-agents and failed steps. It says nothing about how good the work is. **Memory** is what the programs of a session use for themselves. Memory that several programs share is left out, because it would be counted several times.

Orange means that something waits for you or needs a look, for example when two sessions change the same file or the same command fails again and again. The number on the tab counts the sessions that work. It turns orange and counts the sessions that wait for you when there are any.

### When a session asks you something

A question opens right at its session on the map, also when a client wants a permission or has a plan. You see everything that belongs to it: the whole command or plan, all questions and all options. Choose one or write your own answer, and press **Answer**. The client gets it as if you had typed it in the session.

- **Whole conversation** opens what was said before in the panel beside the map, with the question below it. You can answer there too. What you have chosen and written so far comes along.
- **Your own words.** For a question they are the answer. For a permission they mean no, and the session gets them as your next message. For a plan they say what to change.
- **Several sessions.** Only one question is open at a time. The number in it leads to the next one, and so does the orange **waits for you** above the map. Close it or press **Esc** to put all of them away. The orange line on each session brings its question back.
- **Codex can ask without waiting.** It then goes on with its work, and your answer reaches it as a message.
- **In another window.** You see what such a session asks, but you answer it where it runs. Codex and OpenCode do not write down that they wait for a permission, so there Fledgent cannot know it.

Fledgent never answers for you. Before it presses a key, it checks that the question on the screen of the session is still the one you have seen. If it is not, or if the client shows something unknown, you get a message and can open the session.

### Containers

If Docker runs on your computer, **Running** lists every container that belongs to the project, also the stopped ones. It works with Docker Desktop, OrbStack, Colima, Podman and everything else that `docker context ls` shows for this computer. Fledgent only looks: it never starts Docker, and it never deletes a container or a volume. If Docker is not running and the project has a Compose file, the page says that the containers are not known.

A container belongs to the project when one of these is true. Open it to see which one:

- Compose has started it from a file or folder of the project, or of one of its worktrees.
- It is the dev container in which an editor opens the project, or Supabase has started it for the project.
- It uses a folder or a file of the project.
- An agent has started it with `docker run` or `docker create` in a session of this project. Fledgent finds this in the log of the session. It compares the name, or without a name the image, the arguments and the time.

A container that a script or a test library has started, and that uses no folder of the project, says nothing about where it belongs. So it is not listed.

Select a container to see its output, the processor time and memory it takes, its addresses and its image. Both count in the figures of the project. **Stop** gives it ten seconds to end, and **Start** starts it again. What it has stored stays. One that was started with `--rm` is deleted by Docker when it ends, and Fledgent says so before you confirm.

### Source control

The box at the top of the map has one line for the folder of the project, and one for each worktree in which something is open or a session runs. It shows the branch, how many files and lines differ from the last commit, how many commits are left to push or pull, and the last commit. A dot beside a commit says how its [CI runs](#ci-runs) ended.

Select a folder to see:

- **The local changes, grouped by the session that wrote each file last.** Fledgent takes this from the logs of the sessions: what their tool for editing has changed, and which files a command names that was running when the file was written. What you changed yourself, what a session left that has ended, and what no log explains is under **Not traced to a running session**. Select a file to see what is different. Two sessions can change the same file. It is then listed under the one that wrote it last.
- **The commits that are only on this computer,** those that are on the remote and not here yet, and the latest others. Select one for its message, its files and its page on GitHub, GitLab or Bitbucket.

The card of a session says how many of its files are not committed yet. When nothing runs, the box stays on the page, so you can see what your agents left behind.

Fledgent only reads here. It never commits, pushes or fetches. What others have pushed is therefore known only since the **Last fetch**, which the box shows. This works with Git. For Subversion, Mercurial and other systems, the box says which one the project uses and that it cannot be read yet.

### CI runs

If a Git remote of the project is a repository on GitHub, **Running** shows its runs of GitHub Actions. You need the [GitHub CLI](https://cli.github.com) (`gh`), signed in with `gh auth login`. Without it, the box says what is missing.

These runs are listed:

- The last run of each workflow for every branch that is checked out here, in the project or in one of its worktrees.
- The last run of each workflow for your other branches and tags, when it ended within a day.
- Everything that runs or waits at the moment, also for the branches of others. Those are only counted on the map.

One of yours that has failed within a day is also named in the line at the top of the page. Open a run to see why it is listed, what each of its jobs does, and at which step it has failed. Fledgent only looks. To start a run again, cancel or approve it, select **Open on GitHub**.

GitHub is asked only while **Running** is open: every 15 seconds while something runs or after a push, and otherwise once a minute. The switch in the details of the box turns it off for this project. Other places that run CI, such as GitLab, are not supported yet.

### Services

A service is listed when a program of the project has an open connection to it. That can be a program of a session, a client itself, or a program that you have started in the folder. So there is nothing to set up. Open the box to see who uses each one.

- On this computer everything counts that is no part of the project: PostgreSQL, Redis, Ollama, a browser with its debug port, or the server of another project.
- On other computers only databases and similar services count, by their usual port. Everything else there is a website.
- A container of the project stays in its own box. A container of another project is listed here.
- A service stays in the list as long as the program that has used it runs, also between two connections.

There is no **Stop** here, because other projects can need the same service. Fledgent sees only that there is a connection, and not what is sent. Under Linux and macOS the system does not say which program answers when it belongs to another user. Then the name comes from the port.

### Stop something

When you select **Stop**, Fledgent tells you what will end and what will keep running before you confirm. A session that another app has started can only be closed there. Fledgent never answers an agent for you. The clients record different things, so one session can show more than another.

## Grown

The **Grown** page shows the way of every skill, from its source to your project. Your sessions and documents are on the left, each skill has a row in the middle, and your project is on the right. It is the same list as in the **Grown** card of the **Map**, with room for the whole way of each one. A line leads from the source of a skill through its row to the project. Point at a source, a skill or your project to see what belongs together.

Every row has three stops:

1. **Draft.** The skill was written from your sessions or a document. Nothing uses it yet.
2. **Testing.** A client you are signed in to solves short tasks with and without the skill. You see how far the test is, and then the share of right answers without and with it.
3. **Published.** The answers got better, so your project has the skill now. If they did not, the skill is left out. It stays at the end of the list, and you can still publish it.

A rule is one sentence that every session starts with, and check commands have already passed in your sessions. So neither needs a test, and they go from **Draft** to **Published**.

What waits for you is orange. **Test** in a row tests that skill, and the button at the top of the list tests all of them. The number of short questions is beside it. They use your plan, not an API key. **Stop** ends the tests. With **Learn automatically** on, the project does all of this by itself.

If your project has documents that it doesn't learn from yet, such as `README.md` or `docs`, they are under **Found in your project** or **Add documents**. One click drafts skills from them.

Select a skill to see its whole way:

- **Where it comes from.** The sessions or the document, with its lines.
- **What it teaches.** Its text, with the line of the document beside each rule. The grade comes from the same checks as on the **Skills** page.
- **The test.** The share of right answers without and with it. A skill from sessions is tested on past sessions that were held back from learning. **Questions and answers** shows what the client was asked.
- **Published.** The version it was published in and how often each client loaded or opened it. Only sessions started from Fledgent count, from the moment the project got the skill. **Undo** takes back the last change.

Here you can also publish a draft without a test, dismiss it, copy a skill's text or remove a skill from the next version of the profile. With **Learn automatically** on, some of these buttons are under **Advanced**.

**Test skills** below the project tests skills that the project already has. The ones without a test are chosen already, and the tested ones are below them with their last result.

## Features

**Features** has the optional parts of a project. Each has its own switch, and none turns another one on or off.

| Feature | What it does | New project |
| --- | --- | --- |
| **MCP & Skills Optimization** | A session loads your MCP servers and skills when it needs them. See [below](#mcp--skills-optimization) | On |
| **Built-in Tool Optimization (Freehand)** | One Bash tool does the work of many tools of the client. See [below](#built-in-tool-optimization-freehand) | Off |
| **Tasks** | A board for the work of the project. It opens with the folder it had last, or with `.tasks` in the project. See [Tasks and runs](#tasks-and-runs) | Off |
| **Messages between sessions** | An agent writes to another session of the project, in any client. See [Messages between sessions](#messages-between-sessions) | Off |

**Open the tool map** on one of the first two opens the page that both share, with its part marked. See [Tool Optimization](#the-tool-map).

The same switches are under **Auto learn → Features** on every page of the project, and in **Features** on the [Map](#project-map).

A project that you added before version 0.17.0 keeps what it had until you change a switch. If it used Freehand, **Built-in Tool Optimization** is on, and its sessions get the servers you turned on for all clients. If it did not, both are off.

## Files added to your repo

Fledgent writes into a project only what you choose: its [instructions, rules and skills](#instructions-rules-and-skills-as-files), its [tasks](#tasks-and-runs), and skills and apps that you install there.

When you choose **In this project**, each client also gets a small profile, so that it knows the project without Fledgent. For a project named `shop`:

| Client | File |
| --- | --- |
| Claude Code | `.claude/agents/shop.md` |
| Codex | `.agents/skills/shop/SKILL.md` |
| OpenCode | `.opencode/agents/shop.md` |

Such a profile is made from the files of the project and follows them. It names no session, no ID and no full path. With another choice there is none, and sessions that you start in Fledgent get everything as before. A profile that an older version has written stays until you choose a place.

**Profile out of date** in **Your clients** means the instructions Fledgent would write have changed since it saved that file. This can happen after a Fledgent update. Select **Update** to refresh one profile. The client program stays the same.

To refresh all outdated profiles for this project, open **Auto learn** and turn on **Auto-update client profiles** under **New sessions**. It checks now, when Fledgent opens and during automatic session scans. It skips files you edited or removed. The switch starts off. Turning it off leaves the usual updates in place when you change project instructions or start a session.

Fledgent never commits for you. Review the diff first, because these files can contain private conventions.

### Instructions, rules and skills as files

Fledgent keeps the instructions, rules and skills of each project as files. **Project settings → Project files** shows them and opens their folder, and `fledgent files` names it. You choose where they are when you add the project, and can change it there at any time:

| | Where | Who has them |
| --- | --- | --- |
| **Managed by Fledgent** | `~/.fledgent/projects/<id>/files/` | Only you, on this computer. A project from before this choice starts like this |
| **In this project** | `.fledgent/` in the project folder | Everybody who gets the project from source control, and your other computers |
| **In this project, not in source control** | `.fledgent/` in the project folder | Only you. Fledgent adds the rule that leaves the folder out, and takes it back when you choose something else |

Before anything moves, the page lists the files, who can read them afterwards, and every line that looks like a key. In a terminal:

```bash
fledgent files use project --plan   # shows the files and what is in the way, and changes nothing
fledgent files use project
fledgent init --files project       # for a new project
```

- **On a second computer,** get the project from source control and add its folder. The setup shows what is in the files and asks whether to use them. In a terminal, `--files project` is the yes. It has the same instructions, rules and skills.
- **Nothing is committed for you.** Files that were shared once stay in the history of your source control, also when you choose another place later.
- **Keys stay here.** Before others can see a file, Fledgent looks for passwords and keys and names the line. Take the key out, or select **It is not a key**. In a terminal that is `--no-key` with the ID from `--plan`. The search knows common forms and can miss one, so read the files before you share them.
- **What Fledgent learns by itself** is used at once. In a project that others share, it stays on this computer until you select **Share** in **Project files** or run `fledgent files share`.
- **Another branch, or a drive that is not connected?** Everything stays in use without the folder, and nothing is deleted. **Restore** or `fledgent files restore` writes the files again.

They work the same in all three places:

- **Read and copy them without Fledgent.** They are Markdown and JSON.
- **Edit them with any program.** Your next session has the change. For a day, **Project files** shows what has changed, with **Undo**. Later it is in **History** like every other step.
- **A mistake stops nothing.** When a file can not be read, its last good text stays in use. **Project files** shows the file and the line, and **Restore** repairs it. What was in it is kept in `kept/` beside the files.
- **Changed here and there?** Different lines are joined. When you and Fledgent have changed the same text, both are kept and **Compare** shows them. Use one of them, or settle all at once with one rule, such as the newer one. `fledgent files keep newer` does the same.
- **Deleting means deleting.** An empty `rules.md` is a project without rules, and a skill goes with its file. Without the whole folder nothing is lost. Fledgent writes its own folder again by itself, and one in your project when you ask for it.

When Fledgent starts to use your files, it first copies its database to `~/.fledgent/backup/`. After you delete a project, the files that Fledgent managed are in `~/.fledgent/removed/`. Both stay for 30 days. A `.fledgent/` folder in a project stays there.

**When the database is lost,** add the folder of the project again. Its name, type, instructions, rules and skills come back from the files, wherever they are. Settings, Team members and MCP servers do not.

## How client sessions work

When you start a client with `run` or in the app, it gets the project's rules, skills and app instructions. The client keeps its own model, account, conversation and approval prompts. Fledgent does not approve commands for you and does not change the client's global configuration.

### Make requests smaller

A client sends the descriptions of its tools, MCP servers and skills with every request. Two features make this smaller, and you can use one, both or none:

| MCP & Skills | Built-in tools | What a session gets |
| --- | --- | --- |
| Off | Off | Everything as the client does it itself |
| On | Off | Servers and skills on demand, and the client's own tools |
| Off | On | The client's own servers and skills, and Bash in place of many tools |
| On | On | Servers and skills on demand, and Bash in place of many tools |

**Your clients stay as they are.** Both features only add options to a session at its start. No settings file, skill, server or permission of a client changes, so there is nothing to put back when you turn one off, or when a session breaks off. Whatever you change in a client counts from the next session on. A change of a switch also counts for new sessions, and open ones stay as they are. **A client that you open outside Fledgent never notices any of this.**

How much it saves depends on what you have. With 3 servers of 20 tools each and 30 skills, the first request of a session was this much smaller, measured with the installed clients and a stand-in for the model:

| Client | MCP & Skills | Built-in tools | Both |
| --- | --- | --- | --- |
| Claude Code 2.1.358 | −15 % | −13 % | −29 % |
| OpenCode 2.6.7 | −21 % | −12 % | −34 % |
| Codex 0.180.0 with a GPT-6 model | About the same | −7 % | −8 % |

These clients put off a part of this themselves already, and Codex does so the most with its own models: there the first feature saves nothing worth naming in a request, but fewer servers start. With a model that Codex does not know, it sends every tool in full, and the first feature saves half. Run `npm run eval optimization` to measure it on your computer.

### The tool map

**Features → Open the tool map** shows on one map what you have, how it is handled and what the next session gets. Both switches are above it, and it follows them at once. Choose the client there, too. Only the clients installed on this computer are in the list.

- **Left: what you have.** The client's own tools by what they do, and your MCP servers with the number of their tools, and your skills.
- **Middle: how it is handled.** **Freehand** is what comes when a session needs it: Bash, **find** and **call**, or all three. **Stays in** has what the client goes on doing itself, and **Cannot be removed** says why for each. Point at anything, and the screen shows how a session of this client uses it.
- **Right: what the session gets.** The number of tools it starts with and where they come from. **Run with** starts one, and below it are the launch options and the instructions for the agent.

The numbers above the map compare a session without both features with the one you get now. They count tools, not tokens: a skill is no tool, and neither is one that is only looked up. `+` means there are more, because a server has not said how many tools it has, for example one that needs a sign-in.

**Look after servers and skills** without leaving the map: click **MCP & Skills**. The panel lists them all with a search, says how each one gets into a session and why, and has a switch for each. It also finds the ones that this project does not need.

### MCP & Skills Optimization

It is on for a new project. `fledgent on-demand on` and `fledgent on-demand off` change it, too.

| | On | Off |
| --- | --- | --- |
| **MCP servers of the client** | Reached through Fledgent when they are needed | Started by the client itself |
| **MCP servers that you turned on in Fledgent** | The same way | Given to each new session, and its client starts them |
| **Skills of the client** | Read when they are needed | Loaded by the client itself |
| **Skills that Fledgent keeps** | Read when they are needed | Given to each new session of Claude Code and OpenCode. Codex cannot take a folder for one session, so it gets their names and a command to read them |
| **What you turned off,** in the client or here | Stays off | Stays off |

A session gets a small MCP server, `fledgent_tools`, with two tools: **find** lists servers, tools and skills, and **call** runs a tool. Your client asks you before **call**, by its own rules. A server starts with its first question and stays until the session ends.

- **Each client has its own.** A server of Claude Code is not in a session of Codex, unless you open it on the **MCP** page and choose **Share with all clients**.
- **Your own browser.** Claude Code and Codex can work in the browser where you are signed in, with their extension for it, in every project and for every team member. In Codex the ChatGPT desktop app has to be installed, and you allow each new site once it asks. To leave it out of one project, turn off `node_repl` on the **MCP** page. OpenCode has no browser of its own, so share an MCP server for it.
- **What stays with the client.** Some servers and skills have rules in the settings of the client, for example a permission for one of their tools, or a list of allowed tools. Only the client can keep to such a rule, so it goes on loading them. The [tool map](#the-tool-map) names the reason for each one. The same goes for a server from a file of the repo that you have not approved yet: the client asks you about it, not Fledgent.
- **Codex goes on with its own list of skills.** It names a skill in a few words and reads it when it is needed, so there is nothing to save.
- **A client can refuse it.** If its rules forbid servers like the one of Fledgent, its sessions load everything themselves, and the page says so.
- **An approval can count for more.** If you tell the client to always allow **call**, that counts for every server that comes this way.
- **While it is off,** a server with a [saved key](#storing-mcp-keys) waits, and so does one of which only some tools are allowed. The **MCP** page names them. It also says how many tools the others add to every request, and offers to turn off what this project does not need.

**Turn off what a project does not need** on the [tool map](#the-tool-map), on the **MCP** page or on the **Skills** page. That counts for this project only, in both states of the switch, and the client keeps the server or skill. From the terminal, use `fledgent mcp leave NAME` and `fledgent mcp use NAME`.

**To have a server outside Fledgent as well,** open it on the **MCP** page and choose **Install in a client**. This is the only place where Fledgent writes a server into the settings of a client, and it uses the client's own command for it. Codex keeps its servers for all projects.

### Built-in Tool Optimization (Freehand)

It is off for a new project. Then sessions keep all tools of their client, and Python is not needed. `fledgent freehand on` and `fledgent freehand off` change it, too.

When it is on, a session gets one Bash tool from [Microsoft Freehand](https://github.com/microsoft/FreeHand) over MCP. Fledgent removes a client's own tool only when Bash can do the same work, such as reading, searching and editing files, running commands and opening web pages. Everything else stays, for example web search, other agents, questions to you and plan mode. Agents that the session starts get the same limits. Codex has no option to turn off `apply_patch`, so its instructions tell it to edit through Bash instead.

**Commands run in your real project folder with your own user permissions. This is not a sandbox.** The sandbox of the client does not apply to them. It still asks you by its own rules. Read each command before you approve it, and don't use Fledgent with repos or instructions you don't trust.

The [tool map](#the-tool-map) shows the Bash command for each tool, and which ones cannot be removed and why.

A team member keeps its prompt and skills in every combination. Its tool permissions and MCP servers need **MCP & Skills Optimization**, and its private memories need one of the two.

## Skills

The **Skills** page has two parts. It opens on **Installed**.

**Installed** shows the skills that your clients find in this repo, in your home folder, and the ones this project learned:

- **Grade.** Nine checks on your computer look at the header, name, description, whether it says when to use it, length, missing files, dangerous commands, instructions and differing copies. A is best. A skill that clients can't read, or with dangerous commands, gets an F.
- **Use.** The sessions that loaded a skill, in this repo and everywhere. They are counted from the local session history when you open a project, at most once an hour. **Check usage** counts them at once.
- **Test.** A client you are signed in to solves three short tasks with and without the skill, and a separate call compares the answers without knowing which is which. That takes five calls on your plan for each skill. No API key is used. A skill that doesn't help gets a lower grade. If the client solves everything without it too, the test counts as undecided.
- **Clean up.** Skills that were not used for 60 days, were never used, have a low grade or can't be read are suggested for removal, with the tokens it saves in each session. A skill younger than 14 days is never called unused. Turn on **Always keep** for the ones you need anyway. Removed skills are kept by Fledgent, and you can restore them.

Open an installed skill, choose **Add to team member**, then select **Add** beside a name. The skill stays on that member’s own list, even when **From the project** is off for them. Other members keep their existing access.

**Discover** is a market of skills from [skills.sh](https://skills.sh) and [SkillMD](https://skillmd.com):

- Lists of the most installed, the fastest growing, the official and the verified skills, and those that fit what your repo is made of.
- What people install by topic, with the trend of the last eight weeks.
- For each skill a grade, what it costs in every session, its licence, its files and the reports of independent safety scanners.
- Search, or paste a link to a skill on GitHub, skills.sh or SkillMD.
- Select **Install** and choose the project icon or a member’s portrait. The project choice installs in this repo. A member’s choice keeps the files in Fledgent’s app data and gives that member access. Open the skill card to read the checks, pick clients or change the installation folder. A failed safety check always requires review.

The **Map** shows which installed skills this repo's sessions used, and has the same clean-up button. To let your client look for skills that fit the project, use [Optimize project](#optimize-project).

## MCP servers

The **MCP** page is where you choose the servers of the current project. What you add or share there works in every client. The page works like the **Skills** page: **Installed** shows what this project has, **Discover** shows what you can add.

**Installed** lists the servers you added, the servers found in your client configuration and the built-in ones that are on. Each has a switch and a result. **Only Claude Code**, for example, means that the server is in the settings of that client and only its sessions use it. Its switch takes it out of the sessions of this project, and the client keeps it. To use it in the other clients as well, open it and choose **Share with all clients**. **Check servers** starts the ones that are on and asks for their tools, without calling one. **To fix** shows the ones that do not answer. Open a server to see what it may do, where it runs, its tools and the commands to call it. A new or changed entry in a configuration file of the repo needs your approval before it can run.

Click **Turn on** or **Add** and choose the project icon or a member’s portrait. Open the card to review the server first. **Add MCP** offers the same choices in the setup form. Choosing one member leaves the project switch and the other members’ access unchanged. Find that server under **Team** on the chosen member’s profile.

For a server already enabled in the project, open it and choose **Add to team member**. Check the permission shown beside the member’s name, then select **Add**. To change permissions or lock individual tools, open the member in **Team**.

**Discover** has servers to turn on or add. Filter them by task, or by where they run:

- **Built in:** 91 read-only tools. They run on your machine, need no download and start only when called. See the [full list](LOCAL-MCP.md).
- **From other projects:** 21 servers that need no key, such as Semble, CodeGraph, Context7 and Basic Memory. The app shows the command or the address first. Nothing is downloaded or contacted until you choose **Add and turn on**. Unlike the built-in ones, they are not all read-only: Basic Memory and Obsidian write notes.

Three groups help an agent read less and know more:

| Group | Built in | From other projects |
| --- | --- | --- |
| **Save tokens** | Outline of a file, source of one function, short log, token size of files | Semble |
| **Code graph** | Module map, files affected by a change, uses of a name, import cycles | CodeGraph, Code Review Graph, Codebase Memory |
| **Knowledge** | Search, contents and single sections of your documents | Library documentation, notes and web search |

Servers from other projects that run on your machine need Node.js (`npx`) or uv (`uvx`). The first start downloads a fixed version and can take a few minutes. A server starts with its first question and stays until the session ends. One with a saved key or a list of allowed tools starts again for each call, which takes some seconds. The code graph servers build an index first: after you add one, its row in **Installed** shows the command or the first call to use.

**Add MCP** registers any other stdio program or Streamable HTTP server.

To add a server from the terminal, save its configuration as JSON:

```json
{"name":"my-tools","description":"Internal tools","transport":"stdio","command":"node","args":["/absolute/path/server.mjs"],"env":["MY_TOOLS_TOKEN"]}
```

```sh
fledgent --root ../shop mcp add < my-tools.json
fledgent --root ../shop mcp enable my-tools
```

In PowerShell, use `Get-Content my-tools.json | fledgent --root ../shop mcp add`.

`env` takes variable names, not values. Don't put secrets in the URL, command, arguments or description, because that configuration is stored as readable text.

Inside a session, the agent looks a server up with the **find** tool of `fledgent_tools` and uses it with **call**. If the session has the [Bash of Freehand](#built-in-tool-optimization-freehand), `freehand mcp`, `freehand mcp tools SERVER` and `freehand mcp call SERVER TOOL '{}'` do the same. A session of [Optimize project](#optimize-project) can also change which ones are on, with `freehand mcp search`, `freehand mcp add` and `freehand mcp remove`.

### Storing MCP keys

Key storage is off by default. When adding a server, turn on **Save key in the encrypted vault** to store an HTTP bearer token or one environment variable value.

- One passcode of at least 10 characters protects all stored keys on the machine. It is never written to disk and cannot be recovered. If you forget it, delete the stored keys and enter them again.
- **Lock now** stops sessions opened from the app from using stored keys. In the web version, lock the vault before you leave the machine.
- An enabled server receives the real key, so enable only servers you trust. The vault does not protect against malicious software running under your account.

## Memory

Open **Memory** in the main menu to see what your clients remember, in all projects and in each of them. The **Memory** tab of a project shows the same for its folder, and what else its sessions start with. All of it is read by itself when you open the page.

The graph shows all of them and how they belong together. The panel beside it has the same memories as a list, the newest first, or in a project [those that are used most](#how-memories-are-used), and what you open takes the place of the list until you go **Back to the list**. Pull the edge between both to make the list wider. In a narrow window, **List** and **Graph** switch between them.

**Search memories** looks through the whole text and shows the best match first. A part of a word is enough, and accents do not matter. When only a few memories have all of your words, those with some of them are below, under **Close matches**. The button beside the field narrows the list down to one kind, project, member or writer, or to what is **New this week**, and the graph follows.

Each client remembers in its own way. Select its name at the lower left of the graph, or under **How each client remembers** below the list, to see how it stores, and how much. In a project, this shows only what the client has written there:

| Client | For one project | For all projects |
| --- | --- | --- |
| Claude Code | A folder of notes in `~/.claude/projects`. Every session starts with its list, `MEMORY.md`. Sub-agents can have notes of their own | The rules in `~/.claude/rules`, and `~/.claude/CLAUDE.md` |
| Codex | One notebook in `~/.codex/memories`, in which each part says for which folders it counts. Codex writes it only when **Let Codex remember** is on, and uses a part of your plan for it | The same notebook, and `~/.codex/AGENTS.md` |
| OpenCode | No memory of its own. Fledgent tells its sessions what you add | `~/.config/opencode/AGENTS.md`. Without this file it reads the `CLAUDE.md` of Claude Code |

- **Add something.** Write a sentence into the field below the graph and press Enter. Fledgent guesses what it is about and shows how each client gets it. You can change both, and who should know it. Sessions know it from their next start, and Codex works it into its notebook later.
- **See who wrote it.** The logo at the end of a row is the client that wrote the memory, or you. **Clients** groups the graph by writer. Who knows a memory is in the open memory, under **Who knows it**.
- **Change, move or delete it.** Select a memory to open it. The arrow keys go on to the next one. **Who knows it** brings the same memory to another client. What Codex has written itself cannot be changed, so **Correct it** leaves a note for it. **Undo** takes back the last change, and what you delete stays under **Recently deleted** for 30 days.
- **Search words** are other names for a memory, such as *mute, audio, âm thanh* for *The app never plays a sound*. A search finds it by these, too. Your clients write some for each new memory, **Optimize** [adds them to older ones](#optimize-memories), and you can change them where you change its text.
- **To check**, in orange above the list, has the notes that Claude Code does not find, because neither its list nor another note leads to them. They are marked **Sessions don’t find it**. Select one, and then **Put it on the list**.
- **Read the colors.** Every memory is a dot, and a line means that one links to the other. The dots are grouped by **Use**, **Projects**, **Clients**, **Kinds** or **Members**, and each group has a color of its own. Memories that link to each other have almost the same color, so it changes step by step from one circle of them to the next. The more connections, the larger the dot and the stronger its color. In the list, the icon of a memory has the color of its dot.
- **Look around.** Point at a dot: its neighbors stay clear, and the others fade the more, the more links they are away. Select it to read it. Pull a dot, and the others follow. It stays where you put it, and one that you throw comes back by itself. Zoom with the wheel, and drag the background to look around. With the keyboard, the arrow keys go from dot to dot, Shift and an arrow key move one, Enter opens it, and Ctrl+Z takes a move back.
- **Folders that are no project yet** can have memories as well. **Add as a project** makes one of it.

Fledgent never changes the `CLAUDE.md` or `AGENTS.md` of a repo for this.

### How memories are used

**Use** is how the **Memory** tab of a project opens. It shows which memories your sessions work with:

- **Larger is used more.** The size says how many sessions have opened a memory, and what is used most is nearest to the middle. What no session has opened is a small dot at the edge.
- **Closer is used together.** Memories that are opened in the same step count most, and those of the same session a little. The more often that happens, the shorter and stronger the line between them. Circles of memories that belong to the same work get a color of their own.
- **Replay** shows how it came to this, day by day: dots grow as sessions open them, light up when they are used, and appear when a session writes them. Pause it, or drag over the bars to any day. The arrow keys do the same.

The list beside it is sorted by use as well: **Used often**, **Used now and then** and **Not opened yet**. Open a memory and **How it is used** says how often it was opened and changed, in how many sessions, by which client and when. **Opened together with** has its closest neighbors. The button at the end of a row writes a link to that memory into this one, so that a session that reads one finds the other. **Undo** takes it back.

Fledgent finds this in the logs of your sessions, in every client. The first time, it reads all of them in the background and the numbers grow while you look. After that it only reads what is new. A memory that a client has in its instructions from the start counts only when a session opens its file, because nobody can see whether the rest was read.

### One memory for all clients

At first, each client only knows what it has kept itself. **One memory for all clients** changes that for a project: all of them then read and write the same notes. The switch is in the **Memory** tab of the project, under your project on the **Map**, and under **Auto learn** at the top. **Memory** in the main menu has one switch for all your projects at once. While it is off and a client misses a memory, the tab and the **Map** say how many. While you [add a project](#adding-a-project) it is part of **Stay in sync**. For a project from before, it is off until you turn it on.

- **Which notes:** those that Claude Code keeps for this project. When it keeps none, because it is not installed or its memory is off, the project gets a folder in `~/.fledgent/memory/projects`.
- **What a session gets:** a list of the most useful notes that its client does not know yet. It can read them, search in all of them, and write new ones. Each note says which client wrote it.
- **What Fledgent has told a client so far** becomes notes for all of them. **Undo** takes that back.
- **Who gets them:** the notes also go to the provider of each client that you use in this project. A password or key that Fledgent recognizes is left out, and the command that writes a note refuses it.
- **Turning it off** deletes nothing. What is in the folder of Fledgent is not listed while it is off, and comes back when you turn it on again.
- **Sessions that you start outside Fledgent** only hear of the notes when the profile of the project is installed for their client. Claude Code always starts with its own.

In a terminal, `fledgent memory` reads and writes the same notes. See [the commands](CLI.md).

### What your clients do not have in common

Each client reads its own files. Claude Code looks into `CLAUDE.md`, and Codex and OpenCode into `AGENTS.md`, so a rule that you change in one of them is still the old one for the others. The same happens with skills, which are in several folders, and with MCP servers, which each client has in its own settings.

Fledgent finds these mismatches and solves them **without changing one of your files**. **Your clients** on the [Map](#project-map) has a line for them, such as **5 differences**. It is only about the clients that work with this project.

- **Solve** on that line solves everything that is safe with one click.
- **Select the line** for the list. Each entry says who misses something, or has all versions with their file. There you choose which version counts with **Use this**, or keep both with **Leave it**.
- **One rule can decide the rest:** the version changed last, the one that most clients have, or the one of a client.
- **Settled** at the end of the list has everything that you have solved or left. **Take back** opens it again.
- **Sync instructions and skills** solves all of them by one rule, now and later: each time that a session starts or you open the project. The switch is under your project on the **Map** and under **Auto learn**, where you can also choose the rule. At first, the version changed last counts.
  - **You are asked only where the rule would have to guess,** for example when both files were changed at the same moment, or when a client cannot read a file. The line then says how many need your decision, and one rule can settle all of them.
  - **Settled** shows each of them with its versions and the one in use. **Use this** takes another one, and **Take back** leaves both as they are from then on.
  - **An MCP server is never turned on by itself.** It is listed under those that stay as they are, and so is what somebody has taken out on purpose.

The same works in a terminal:

```sh
fledgent sync               # what does not match
fledgent sync solve --all   # solve everything that is safe
fledgent sync undo ID       # take one back
fledgent sync auto newer    # settle what differs later by this rule, or `off`
```

- **Instructions:** a session is told what the files of its client do not say, or say in an older form.
- **Skills:** a session is told where to find a skill that its client does not look for, or which of two versions counts.
- **MCP servers:** Fledgent turns the server on for the project, so that every client has it. One that only works with [MCP & Skills Optimization](#mcp--skills-optimization) stays with its client while that is off.

**Safe** is only what nobody contradicts. When two files say something different, Fledgent decides alone only if just one of them has changed since both were the same, or if the project shows it: with a `pnpm-lock.yaml`, "use pnpm" is right. For all others one answer is enough: with `sync solve --all --rest newer` the side counts that was changed last, with `--rest most` the one that most clients have, and with `--rest claude` the one of this client. You can also choose for a single one with `sync solve ID --with NUMBER`, or leave it as it is with `sync leave ID`. A server that a file of the project names is never turned on without you, because it starts a program that somebody else may have chosen.

A solution belongs to the texts that you have seen. When one of them changes later, the mismatch is open again, unless a rule settles it. **Sessions that you start outside Fledgent** only read the files of their client, so they do not get any of this.

### Optimize memories

Over time memories repeat each other, some are no longer true, and some are hard to find. Select **Optimize** above the list of the page or the tab. As soon as suggestions wait for you, the button stands out and says **Review**, with their number. While they are open, the map shows only the memories that they are about. Select one to read it, and **Suggestions** leads back.

Some of them need no client and are there at once: a note that nobody finds, a line of the list that leads nowhere, and the same note in two files. For the rest, a client has to compare the memories:

1. The panel says how many memories, questions and tokens it takes. Two questions are usual, and one more when memories have no search words. **Done by** chooses the client. Without a choice, each client gets its own memories.
2. **Compare now** starts it. You can go on with something else, **Stop** ends it, and a message tells you when it is done. Meanwhile you can read [what is asked and answered](#what-fledgent-itself-asks).
3. **When a question gets no usable answer**, for example because your plan has reached its limit, it is asked up to three times. If that does not help, the other answers still count, and the other projects still get their turn. The panel then says how many memories still have to be compared. **Try again** asks only about these, also with another client, and **Questions and answers** shows what the client said.
4. Each suggestion shows what goes, what comes, and which other memory proves it. You decide on each one, or select **Apply … safe ones**.

| Suggestion | What it means |
| --- | --- |
| **These say the same** | One memory stays, and the others go into it. Links to them lead to the one that stays |
| **No longer true** | A newer memory shows that a sentence is wrong. Only this sentence is changed |
| **These disagree** | Nothing shows which one is right. **This one is right** makes the other one say the same. You can also correct one yourself, or select **Both are right** |
| **Nobody finds it** | A line in the list leads to the note again |
| **A line that leads nowhere** | The note is gone, and its line goes as well |
| **The same note twice** | One of the two files goes |
| **Easier to find** | These memories had no search words, and your client has thought of some. What they say stays as it is. However many there are, they are one suggestion |

- **Safe** means that nothing gets lost, and that another memory proves everything new. **Look first** marks the sentence that could get lost or that nothing proves.
- **Only search words are missing?** When everything has been compared already, **Add search words** asks for these alone.
- **Keep as it is** leaves everything as it was, and the same is not suggested again. For search words it is **Not needed**.
- **Improved** lists what was changed in the last 30 days. Select an entry to see what went, what came and why. The button beside it brings the old version back, and **Restore all** does that for all of them. An open memory has the same under **Earlier versions**. What you restore is left alone from then on.
- **Optimize automatically** is off at first. Once it is on, new memories are compared and get search words by themselves while the app is open: each project at most once a day, and at most six of them a day.
  - **Fledgent decides.** Each change is marked **auto**, and **Best guess** when not every detail in it is proven. An improved memory has a small star in the list for a week.
  - **You are asked only about contradictions:** when two memories disagree and nothing shows which one is right. Then the button says **Review**, and the **Map** says so in orange.
  - **What could lose something stays as it was.** The panel has these below, closed, and you can still make each change yourself.
  - **For one project**, turn it on in its **Memory** tab, under your project on the **Map**, under **Auto learn** at the top, or in its **Settings**. It is the same switch everywhere. **Auto learn** also shows when the memories were compared and what came of it.
  - **For all projects**, turn it on in the same panel on the **Memory** page of the main menu. It also counts for projects that you add later. You can still turn it off for one of them, and the panel then names it.
- **What is not compared:** what a client keeps in order itself, such as the notebook of Codex, and the rules that you wrote yourself.

The client gets the text of these memories. Passwords and keys that Fledgent recognizes stay on your computer.

## Usage and costs

Open **Cost** in the main menu. The limits of your plans are kept up to date while you see the page, and **Update** also reads the history of all clients again. The page covers this whole machine and shows three things:

- **Subscriptions and limits.** One line for each subscription, with the limit that needs attention first: what is left, when it resets or runs out at the current pace, and any extra credit. Select the line to see its other limits. A client without a limit or credit is not listed. The figures come from the clients: Fledgent runs Claude Code's own usage command and asks Codex's app server, at once when you open the page and then every 30 minutes while it stays open. Opening it again within 5 minutes does not ask a second time, but **Update** always does. That sends no prompt and uses nothing of your plan. Figures older than 45 minutes are dimmed and say from when they are, and a client that did not answer is named. OpenCode has no plan of its own.
- **Usage of all local clients.** Tokens and costs of every client in every folder on this machine, sub-agents included. Group them by model, folder, client or what they were used for.
- **Used by Fledgent itself.** Calls made to create and test skills, and sessions started from Fledgent. Everything else it does runs without a model.

The **Costs** tab of a project shows only what was used in its folder. Its figures are read from the local history by themselves: when you open the project or this tab, when a session there ends, and at least once an hour. That starts no client and asks no provider. Subscriptions and prices are on the **Cost** page, because they are the same for every project.

`costs` reports the usage of this repo, and `costs all` that of all registered repos.

Costs are estimates at API prices, not a bill. With a subscription they show what the same use would cost through the API. Fledgent uses the cost recorded by the client when there is one, then your custom price, then the list price of 28 December 2026 from [OpenAI](https://developers.openai.com/api/docs/pricing/) and [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing). Each call is priced on its own, because long prompts, one-hour cache writes and fast mode have their own rates. Today's prices are applied to the whole period, and discounts and taxes are not included. Models without a published price are listed as unpriced. Logs that a client deleted before the first update are not counted.

## Storage

Open **Storage** in the main menu to see what your clients keep on this computer: their sessions, their programs, caches and leftovers. The **Storage** tab of a project shows the sessions of its folder. The figures are read by themselves when you open the page, and nothing is changed until you choose it.

- **Find what takes the room.** Sort the sessions by size or last use, search them, or show only those of one client or those that you have not used for some time. A session counts together with its sub-agents.
- **Compress** makes the log of a Claude Code session about four times smaller. The session stays in the lists and in the search, and opens as before. Claude Code deletes sessions by itself after 30 days, and compressed ones stay. Sessions of Codex and OpenCode cannot be compressed here.
- **Delete** removes a session for good, so Fledgent asks first. Your project files, the costs so far and what your projects have learned stay.
- **Clean up** takes what nobody needs any more: old versions of the clients' programs, their caches, and files whose session has ended. You see each part with its size and choose.

A session that runs, or that was used in the last five minutes, is never changed.

## Limitations

- Two registered repos can't be nested. A session belongs to the folder it was opened in, including linked Git worktrees of that repo. If it also worked in another folder it is counted, but nothing is learned from it. Logs of sub-agents are read for usage only.
- A session teaches a skill only if a check command passed and a short request in it asked for a check or a finished change, such as a commit or a pull request. A request that names the command doesn't count. Three such sessions are needed, so a repo with many sessions can still have too few.
- History parsing depends on each client's log format and can miss data when that format changes.
- At most three check commands are added automatically. Each needs at least two successful sessions and no recorded failure. Conventions need your approval, unless the project learns from sessions automatically.
- The use of a skill is taken from the session logs. OpenCode, and Codex in older versions, only show it when the agent opens the skill's file. Skills of client plugins are not listed and not removed.
- A skill test uses text only, so it says little about skills that mostly run scripts or tools.
- The lists of skills.sh come from the address its website uses, which is not a documented API. If it changes, search or paste a link instead.
- Built-in MCP tools read only inside the repo and skip symlinks and hidden folders. Results are capped, so large repos may be covered only in part. The code graph tools read import statements and names, so they miss what is decided while the program runs.
- Fledgent can move a session only when its client has saved it. A session that has not had a request yet has nothing to continue.
- MCP servers that need a client's own OAuth session or legacy SSE are not reached through Fledgent. Turn off [MCP & Skills Optimization](#mcp--skills-optimization) for a project that needs one, or leave the server to the client.
- The size of a request is measured, the effect on the quality of the work is not.

[ENGINES.md](ENGINES.md) covers each integration and its limits in detail, and [LOCAL-MCP.md](LOCAL-MCP.md) lists the built-in MCP servers.
