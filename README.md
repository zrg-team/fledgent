<div align="center">

<img src="docs/assets/logo.svg" width="88" alt="Fledgent logo">

# Fledgent

### You lead the project. Your agents work for it.

Make **Claude Code**, **Codex** and **OpenCode** work the way you do.<br>
Fledgent keeps your rules, skills and memory in one local workspace. You decide what the project learns.

[![License: MIT](https://img.shields.io/badge/license-MIT-7ce3c7)](LICENSE)
![Runs locally](https://img.shields.io/badge/runs-locally-7ce3c7)
![No API key](https://img.shields.io/badge/API%20key-none-7ce3c7)
![No telemetry](https://img.shields.io/badge/telemetry-none-7ce3c7)
![Windows, macOS and Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-369880)

[**Download**](https://github.com/zrg-team/fledgent/releases/latest) · [Quick start](#quick-start) · [Your rules](#your-way-of-working) · [Grow](#how-your-project-grows) · [Team & tasks](#would-you-ship-it) · [Apps](#what-are-you-making) · [Principles](#our-principles) · [Guide](docs/GUIDE.md) · [Vision](docs/VISION.md)

<img src="docs/assets/readme/welcome-2027.svg" width="100%" alt="Welcome to 2027! Fledgent 0.20.0. Three Fledgent Bits explore a pixel-art landscape at sunrise.">

**What will you build first?**

[**Explore browser games**](#what-are-you-making) · [**Bring your own project**](#quick-start)

<a href="docs/assets/readme/fledgent.mp4?raw=true">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/readme/hero.svg">
    <img src="docs/assets/readme/bakery-trailer.gif" width="100%" alt="Watch Fledgent at Harbor Bakery. Set one checkout rule for Claude Code, Codex and OpenCode, publish a correction, choose a tester and check the menu yourself.">
  </picture>
</a>

[**▶ Can I order Friday’s loaf?**](docs/assets/readme/fledgent.mp4?raw=true) · 1 min · MP4 · 5.4 MB<br>
<sub>Recorded in Fledgent 0.20.0 with a sample project, simulated sessions and a prewritten website edit.</sub>

</div>

## Your way of working

You use Codex for two projects. Every fix to your shop’s checkout starts with a failing test. For your game, you want to play the first level before anyone builds the second.

**Switch projects and the rules should change. Switch harnesses and your project’s rules should stay.**

Claude Code, Codex and OpenCode are *harnesses*, the programs your agents work through. In Fledgent they’re called *clients*. Each reads different files and keeps its own history.

**Already have a project?** Open its folder to [compare what each client knows](docs/GUIDE.md#what-your-clients-do-not-have-in-common). If your release checklist lives in `CLAUDE.md`, you can share those instructions with Codex and OpenCode without rewriting `AGENTS.md`.

**Starting fresh?** Here’s how you might [set up](docs/GUIDE.md#adding-a-project) a site for Harbor Bakery.

<table>
<tr><td width="82"><img src="docs/assets/bit/flag.svg" width="56" alt=""></td><td><b>What are you building?</b><br>“Help people order bread tonight and pick it up on their way to work tomorrow.”</td></tr>
<tr><td width="82"><img src="docs/assets/bit/rules.svg" width="56" alt=""></td><td><b>How do you like to work?</b><br>“Before changing checkout, write a test that fails on the old version.”</td></tr>
<tr><td width="82"><img src="docs/assets/bit/learning.svg" width="56" alt=""></td><td><b>What should happen by itself?</b><br>“Share the bakery’s notes. I’ll review new rules myself.” Enable shared memory and leave <b>Grow</b> off.</td></tr>
</table>

New sessions you start through Fledgent get your first two answers, even when you run different clients [side by side](docs/GUIDE.md#working-with-agents). Edit them in [Your own instructions](docs/GUIDE.md#instructions).

<details>
<summary><b>Watch setup</b> · One instruction, three harnesses, 12 seconds</summary>

![Set the bakery’s goal, add the test instruction and choose what happens automatically. All three clients show the same answer to “How do we work here?”](docs/assets/readme/bakery-setup.gif)

</details>

## How your project grows

Harbor Bakery makes its olive and thyme loaf only on Fridays. The website says **Order for tomorrow**. The loaf belongs on Thursday night’s menu. By Friday night, it’s too late.

In a **Claude Code** session, you correct the logic.

> Always base availability on the pickup date.

Fledgent can turn a correction like this into a draft rule. Open [Grown](docs/GUIDE.md#grown), check the source and choose **Publish**.

![In Grown, publish the draft from Claude Code. The project map shows the rule reaching Claude Code, Codex and OpenCode while the skill from checkout.md stays in draft.](docs/assets/readme/bakery-grow.gif)

Open [Overview → Map](docs/GUIDE.md#project-map) to follow the rule from its source to all three clients. The skill from the checkout guide is still a draft.

Next week, you open **Codex** through Fledgent.

> Let’s sell cinnamon buns on Sundays.

That’s your whole request. Codex starts with your instruction to write a failing test and the pickup rule from Claude Code. Choose **OpenCode** for the review and it gets both, too.

<details>
<summary><b>How we checked all three harnesses</b></summary>

We used stand-ins for the clients and inspected the instructions Fledgent prepared for each one. The draft was absent from all three. After **Publish**, all three included the pickup rule. After **Undo → Restore**, all three kept the original test instruction and dropped the pickup rule.

You can inspect your project’s instructions in **Grown → View profile** or with `fledgent guide`. A model can still miss an instruction, so check the result.

</details>

### What should the project remember?

<table>
<tr><td width="82"><img src="docs/assets/bit/memory.svg" width="56" alt=""></td><td><b>A fact about the bakery</b><br>Save “We bake olive and thyme only on Fridays” in <a href="docs/GUIDE.md#memory">Memory</a>. Choose who should know it or use one shared memory.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/rules-violet.svg" width="56" alt=""></td><td><b>A rule for every order</b><br>The pickup rule applies to bread and buns alike. In <a href="docs/GUIDE.md#grown">Grown</a>, you can trace it back to the session that taught it.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/testing.svg" width="56" alt=""></td><td><b>A skill for checking a new loaf</b><br>Our <code>checkout.md</code> explains how to check both evenings and the date on the receipt. Fledgent <a href="docs/GUIDE.md#learning-from-documents">drafted a skill</a> locally and linked it to lines 3–5 of the guide.</td></tr>
</table>

### Let the project learn as you work

Turn on **Grow** during setup to learn automatically from sessions. Later, [Auto learn](docs/GUIDE.md#learning-automatically) lets you choose sessions, documents or both.

- **Rules** can be published automatically. If Fledgent finds a conflict with a rule you published yourself, your rule stands.
- **Skills** get tested. Your client answers short questions with and without the skill. Fledgent keeps it if the score improves. [Read the answers](docs/GUIDE.md#what-fledgent-itself-asks) yourself. The test uses your plan and measures text answers only.

Fledgent can update or remove what it learned automatically. You can undo up to ten changes.

## Would you ship it?

Choose **Website** in [Team](docs/GUIDE.md#chat-with-your-team). Give each member their own instructions and skills. The same pickup rule guides three different jobs.

- Ask **Quill**, the writer, to put the pickup date where a customer will see it.
- Ask **Rivet**, the builder, to use that date for the menu and the receipt.
- Ask **Fizz**, the tester, to check that customers can order the Friday loaf on Thursday night and that it’s gone from Saturday’s menu.

Send directly to everyone or use `@name` to choose recipients. Open a member’s terminal to see shared replies under **From teammates** as they arrive. Your next group message includes brief excerpts of new replies. A reply never triggers another model turn on its own. Each member keeps a project session for this chat and can use tools, run tests and edit files within your usual permissions.

![Choose the Website team and type @Fizz. Only the tester is selected for a question about ordering the Friday loaf on Thursday and Friday nights.](docs/assets/readme/bakery-team.gif)

<details>
<summary><b>Watch the task board</b> · Move the menu task and review both test cases</summary>

Turn on [Tasks](docs/GUIDE.md#tasks-and-runs) and make a task from a reply. Put both cases on its checklist. Use **New run** to review the first message and start work. Link the builder’s session to one step and the tester’s to another.

![Drag the menu task into In progress and open its checklist. Offer the loaf for Friday pickup and hide it for Saturday.](docs/assets/readme/bakery-tasks.gif)

Keep tasks as Markdown in `.tasks/` or a private folder. Link child tasks and dependencies to see what’s blocked on the map. Assigning a task on the board or list doesn’t start a run.

</details>

**Keep the final check for yourself.** Open [Results](docs/GUIDE.md#results) and switch between desktop and phone. Choose **Point** and click the button.

> Show the pickup date here. Offer olive and thyme only for Friday pickup.

Choose **Ask agent** to send your words and the spot you picked. The preview reloads as the page changes.

**Count the loaves.** Switch pickup from Friday to Saturday and back. Does the menu change with the date on the button?

![Point at “Order for tomorrow” in Results and type the change. In the edited sample, the olive and thyme loaf disappears for Saturday pickup and returns for Friday.](docs/assets/readme/bakery-review.gif)

*We loaded a prewritten edit for this recording. You can [try the same checks in Results](docs/GUIDE.md#results) on your own site.*

## Where did we leave off?

<table>
<tr><td width="82"><img src="docs/assets/bit/wake.svg" width="56" alt=""></td><td><b>What needs me this morning?</b><br>Open <a href="docs/GUIDE.md#summary">Overview → Summary</a> for replies, reviews, task progress and recent results. Follow a task to the <a href="docs/GUIDE.md#tasks-and-runs">sessions working on it</a>.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/searching.svg" width="56" alt=""></td><td><b>Why did we make that choice?</b><br>Press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on Mac). Search <a href="docs/GUIDE.md#searching">files, conversations and memories</a> together. Open the exact message or line.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/running.svg" width="56" alt=""></td><td><b>Are two agents changing the same file?</b><br>The <a href="docs/GUIDE.md#what-is-running">Running map</a> connects sessions to commands, worktrees and changed files. Open the <a href="docs/GUIDE.md#working-with-agents">sessions side by side</a> to see what each one is doing.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/multitasking.svg" width="56" alt=""></td><td><b>Can someone else finish this?</b><br>Choose <a href="docs/GUIDE.md#handing-work-to-another-session">Hand off</a> on the task. Review a summary, add what’s left to do and choose who takes over. Start the next run with the task and summary.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/costs.svg" width="56" alt=""></td><td><b>What did it cost?</b><br>Check <a href="docs/GUIDE.md#usage-and-costs">usage</a> by folder, client or model. See limits and reset times for supported plans. <a href="docs/GUIDE.md#usage-and-costs">Cost estimates</a> use API rates. Your bill may differ.</td></tr>
</table>

## What are you making?

Choose from **88 apps** in the [gallery](docs/GUIDE.md#apps), including **12 setups** for projects with several stages. Review the instructions, skills, tools and required programs before adding one.

<table>
<tr><td width="82"><img src="docs/assets/bit/apps.svg" width="56" alt=""></td><td><b>Open a shop</b><br>Change your hours and ask <b>Shop opening</b> to check them across the printed menu, landing page and launch post.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/working.svg" width="56" alt=""></td><td><b>Bring a new developer up to speed</b><br>Use <b>Team onboarding</b> to trace a request through your code and turn it into a diagram and an exercise. Can a new teammate follow it?</td></tr>
<tr><td width="82"><img src="docs/assets/bit/costs-lime.svg" width="56" alt=""></td><td><b>Explain a surprising number</b><br>Give <b>Monthly review</b> two months of exports. Ask for the rows behind the biggest change and a slide showing what still needs an explanation.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/results.svg" width="56" alt=""></td><td><b>Build a model for a classroom</b><br>Use <b>Printable neighborhood</b> to prepare a 3D model and a labeled map. Turn the model in <b>Results</b> and point out a wall that looks too thin to print.</td></tr>
</table>

<details>
<summary><b>Watch the 15-second demo</b> of setting up a browser game</summary>

Try **Apps → Games → Browser games**. Play the preview and choose **Create project**. This example uses sample data.

![Choosing Browser games, playing the fox platformer preview and preparing the first request in a new project](docs/assets/demo.gif)

</details>

## Quick start

**[Download Fledgent](https://github.com/zrg-team/fledgent/releases/latest)** for [Windows, macOS or Linux](docs/GUIDE.md#install). To run agents, install and sign in to **Claude Code**, **Codex** or **OpenCode**. One is enough. Fledgent is free and needs no separate account or API key. Your usual plan charges apply.

<table>
<tr><td width="82"><img src="docs/assets/bit/home.svg" width="56" alt=""></td><td><b>1. Open a project</b><br>Select <b>Choose project folder</b> or <b>Add project</b>. Open an existing folder to <a href="docs/GUIDE.md#what-your-clients-do-not-have-in-common">compare what your clients know</a>. For a new folder, choose <b>Start a new one</b> and describe your goal and how you like to work.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/testing.svg" width="56" alt=""></td><td><b>2. Choose what happens automatically</b><br>During <a href="docs/GUIDE.md#adding-a-project">setup</a>, <b>Stay in sync</b> shares memory and syncs instructions and skills by default. <b>Tidy memories</b> is on for folders already in use. <b>MCP &amp; Skills Optimization</b> is on. <b>Grow</b>, <b>Tasks</b> and <b>Built-in Tool Optimization</b> are off by default.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/launch.svg" width="56" alt=""></td><td><b>3. Start with a question or a task</b><br>Choose <b>Finish setup</b> and <b>Open project</b>. Add members in <b>Team</b> to talk through a decision. To start work, choose <b>Run agent</b>, pick a client, describe the result and select <b>Start session</b>.</td></tr>
</table>

> [!WARNING]
> Agents run commands in your real project folder with your permissions. Fledgent provides no sandbox. Review commands before approving them.

<details>
<summary><b>Build from source or try the demo without a client</b></summary>

Install [Node.js](https://nodejs.org) (22.23.1 or later in the 22.x line, or 24.x) and [Rust](https://rustup.rs). In the cloned repository, run the following to open the app in your browser.

```sh
npm ci
npm run setup
npm start
```

For the demo, use `npm run demo` in place of `npm start`. Open **atlas-demo → Results → Harbor Bakery** and try **Point** on the order button. The team, tasks and learning examples above were set up for this walkthrough.

To build a desktop installer, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and run `npm run desktop:build`. Self-built copies don’t update automatically.

</details>

<details>
<summary><b>Command line examples</b></summary>

After setup, run `npm link` once in the Fledgent folder. From your own project, register the folder, scan earlier sessions and review proposed rules.

```sh
cd my-project
fledgent init
fledgent learn
fledgent pending
```

Use `fledgent adopt ID` with a rule you want to keep. Run `fledgent guide` to read the current instructions or `fledgent run --client claude` to start a session.

The app and [command line](docs/CLI.md) support English and Vietnamese.

</details>

## Your project stays yours

<table>
<tr><td width="82"><img src="docs/assets/bit/lock.svg" width="56" alt=""></td><td><b>What stays on your computer?</b><br>Looking through sessions, files and memories runs locally. Fledgent stores its own data in <code>~/.fledgent</code> by default and collects no telemetry.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/key.svg" width="56" alt=""></td><td><b>What goes to a provider?</b><br>Your clients send prompts and context to their providers. That can include synced instructions, shared notes, handoffs and project files a team member reads. Each recipient can use tokens even if they pass. Tool use can take several model calls. Skill tests and <a href="docs/GUIDE.md#optimize-memories">memory comparisons</a> also use your plan.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/back.svg" width="56" alt=""></td><td><b>What changes in my repo?</b><br>Only what you choose: the <a href="docs/GUIDE.md#instructions-rules-and-skills-as-files">instructions, rules and skills</a> of the project with small client profiles, skills you install there and task files. Or nothing, when Fledgent manages them. It leaves <code>CLAUDE.md</code> and <code>AGENTS.md</code> alone and never commits for you. Review files for private details before sharing.</td></tr>
</table>

[See what Fledgent reads, stores and sends](docs/PRIVACY.md) · [Known limits](docs/GUIDE.md#limitations)

## Our principles

<p><a href="docs/VISION.md"><img src="docs/assets/vision/levels.svg" width="100%" alt="From writing every line, to explaining each task, to leading the project through goals, decisions and results."></a></p>

**What will you no longer have to do?** That’s the [first question we ask](docs/VISION.md#how-we-judge-an-idea) before building a feature. You should be able to see how the work was done, change who does it and keep what your project learned.

<table>
<tr><td width="82"><img src="docs/assets/bit/searching.svg" width="56" alt=""></td><td><b><a href="docs/principles/FOCUS.md">Focused on the vision</a></b><br>You decide how the project is built. An agent can suggest a better approach. You decide whether it becomes a rule.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/launch.svg" width="56" alt=""></td><td><b><a href="docs/principles/FAST.md">Fast</a></b><br>The app should feel quick all day and do little while you’re away. We <a href="docs/PERFORMANCE.md">measure</a> session switching and idle CPU and memory use.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/weekend.svg" width="56" alt=""></td><td><b><a href="docs/principles/UI-UX.md">UI/UX</a></b><br>Show what needs a decision first. Keep the original message, file or command close enough to check.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/multitasking.svg" width="56" alt=""></td><td><b><a href="docs/principles/CODE.md">Structured code</a></b><br>Give each job one place in the code and a test that shows it works.</td></tr>
</table>

**The longer you work on a project, the less you should have to explain.** [Our vision](docs/VISION.md#we-are-there-when) is that you can change every agent on the team a year from now and still have the benefit of that year’s work.

## FAQ

<details>
<summary><b>Can I keep working in my editor and terminal?</b></summary>

Yes. Fledgent can read supported session logs from [other windows](docs/GUIDE.md#bring-in-sessions-from-other-places). [Filter sessions](docs/GUIDE.md#filter-the-sessions) by project, member, client, status or date. Start sessions through Fledgent to include synced instructions and skills. Each client keeps its own model, account, conversations and approval prompts.

In the desktop app, terminals keep running when you close the window. The [icon beside the clock](docs/GUIDE.md#the-icon-beside-the-clock) shows an orange dot when a session needs you. See how [updates](docs/GUIDE.md#new-versions) work or check [Storage](docs/GUIDE.md#storage) to see what takes up space and compress old Claude Code sessions.

</details>

<details>
<summary><b>What can I give my team to work with?</b></summary>

<table>
<tr><td width="82"><img src="docs/assets/bit/team.svg" width="56" alt=""></td><td><b>Roles</b><br>Give each member a role, instructions and skills. Ask everyone, mention one member or choose <a href="docs/GUIDE.md#chat-with-your-team">Let them discuss</a> for another round. Open a member’s card to return to their sessions.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/rules-violet.svg" width="56" alt=""></td><td><b>Instructions and memory</b><br>In <b>Your clients</b>, <a href="docs/GUIDE.md#what-your-clients-do-not-have-in-common">compare and sync</a> instructions and skills. On the <a href="docs/GUIDE.md#memory">Memory graph</a>, see who knows each note, share it or correct it.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/market.svg" width="56" alt=""></td><td><b>Skills</b><br>Browse skills from skills.sh and SkillMD in <a href="docs/GUIDE.md#skills">Skills → Discover</a>. Review warnings before installing. <a href="docs/GUIDE.md#optimize-project">Optimize project</a> asks your client for suggestions.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/tools.svg" width="56" alt=""></td><td><b>Tools</b><br>Choose from <a href="docs/LOCAL-MCP.md">91 read-only servers</a> in <a href="docs/GUIDE.md#mcp-servers">MCP → Discover</a>. They run locally on demand. You can also add your own servers and use the <a href="docs/GUIDE.md#storing-mcp-keys">encrypted vault</a> for keys.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/terminal.svg" width="56" alt=""></td><td><b>Smaller requests</b><br>New sessions load MCP servers and skills <a href="docs/GUIDE.md#mcp--skills-optimization">when they need them</a>. Team members’ tool permissions and servers require this. Under <b>Features</b> you can also turn on <a href="docs/GUIDE.md#built-in-tool-optimization-freehand">Freehand</a>, one Bash tool for files, search and commands. See the <a href="docs/GUIDE.md#built-in-tool-optimization-freehand">tool map</a>. Both only count for sessions from Fledgent, and nothing in your clients changes.</td></tr>
</table>

</details>

<details>
<summary><b>What can the project change on its own?</b></summary>

<p><img src="docs/assets/vision/grow.svg" width="100%" alt="Fledgent reads project sources, drafts rules and skills, tests skills and passes what you keep to the next session."></p>

Check the switches in **Auto learn**. Even with learning off, Fledgent can add up to three check commands after each passes in at least two sessions with no recorded failures. You can [restore previous versions of memories](docs/GUIDE.md#optimize-memories) for 30 days.

</details>

<details>
<summary><b>What have you measured?</b></summary>

We measure [app performance](docs/PERFORMANCE.md) and test specific features. The first request of a session gets <a href="docs/GUIDE.md#make-requests-smaller">up to a third smaller</a> with both optimizations, depending on the client. We haven’t measured the overall effect on time, token use or work quality.

We tested [Memory search](docs/GUIDE.md#memory) on 648 sample notes with and without extra search words. With those words, `mute audio` can find a note that says “The app never plays a sound by itself.”

| What we checked | Without search words | With search words |
| --- | ---: | ---: |
| Right note in the top three when the query shares words with the note | 30 of 30 | 29 of 30 |
| Right note in the top three with different wording or another language | 14 of 46 | **35 of 46** |
| A result appeared even though no note answered the question | 2 of 12 | 8 of 12 |

Search words helped most when the wording differed. They also brought up more unrelated notes. You can repeat this [search test](docs/PERFORMANCE.md#a-search-in-them) with `npm run eval memory-search` after building from source.

</details>

## Join the team

**What did you have to explain twice this week?** Tell us what you were making and where the work got stuck. Or [pick one of our seven goals](docs/VISION.md#we-are-there-when), [contribute a change](CONTRIBUTING.md) or [bring your language](CONTRIBUTING.md#languages).

<div align="center">

[Guide](docs/GUIDE.md) · [Command line](docs/CLI.md) · [Changelog](CHANGELOG.md) · [Privacy](docs/PRIVACY.md) · [Vision](docs/VISION.md) · [Principles](docs/principles/README.md) · [Contributing](CONTRIBUTING.md)

</div>

<p><a href="#quick-start"><img src="docs/assets/readme/closing.svg" width="100%" alt="Five Bits in different colors wave. The team is ready. You lead. Open your project, and say where it should go."></a></p>

<div align="center">

**A project should belong to the person who works on it.**<br>
If you think so too, give Fledgent a star. It helps others find it.

</div>

## License

Fledgent is licensed under [MIT](LICENSE). It includes code from Microsoft’s [SkillOpt](https://github.com/microsoft/SkillOpt), [SkillLens](https://github.com/microsoft/SkillLens), [Resource2Skill](https://github.com/microsoft/Resource2Skill) and [Freehand](https://github.com/microsoft/FreeHand) ([version and checksum](engines/freehand/UPSTREAM.md)), each under its own MIT license. Its memory prompts draw on [agentdream](https://github.com/mvplab-ai/agentdream) by mvplab-ai ([origin and MIT license](engines/memory/NOTICE.md)). The build writes notices for bundled JavaScript libraries to `dist/NOTICES.txt`.

Client names belong to their owners. Fledgent is an independent project with no affiliation to those companies.
