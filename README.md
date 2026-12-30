<div align="center">

<img src="docs/assets/logo.svg" width="88" alt="Fledgent logo">

# Fledgent

### Work on your project, not on your agents.

Run **Claude Code**, **Codex** and **OpenCode** side by side.<br>
Share project instructions, skills and memory across sessions.

[![License: MIT](https://img.shields.io/badge/license-MIT-7ce3c7)](LICENSE)
![Runs locally](https://img.shields.io/badge/runs-locally-7ce3c7)
![No API key](https://img.shields.io/badge/API%20key-none-7ce3c7)
![No telemetry](https://img.shields.io/badge/telemetry-none-7ce3c7)
![Windows, macOS and Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-369880)
![MCP](https://img.shields.io/badge/MCP-91%20servers%20included-369880)

[**Quick start**](#quick-start) · [Overview](#your-project-at-a-glance) · [Apps](#start-with-an-app) · [Learning](#it-gets-better-with-the-work) · [FAQ](#faq) · [Guide](docs/GUIDE.md) · [Vision](docs/VISION.md)

<img src="docs/assets/readme/hero.svg" width="100%" alt="Work on your project, not on your agents. A team of Bits in different colors works on one project, and a pointer with the name You leads it. The project has documents, rules, memories, skills, tools, sessions, results, apps, costs and storage. Below it are Claude Code, Codex, OpenCode and the next one.">

</div>

## Your project at a glance

You’ve told Claude Code several times to run tests with `pnpm`. Tomorrow you open Codex in the same folder. How does it know?

Fledgent can turn that correction into a project rule. Publish it once and every session you start here gets it. Each **client** (also called a *harness*) keeps its own model, account, conversations and approval prompts.

The [Overview](docs/GUIDE.md#overview) shows where a rule came from, which clients get it and what they’re working on. In this sample project, six sessions led to the first draft in **Grown**.

![Overview of atlas-demo linking sessions and documents to learned skills, project settings, clients, running sessions and results](docs/assets/overview.png)

*Screenshots and the demo use sample data from `main`. Your installed version may look different. See the [changelog](CHANGELOG.md) for changes by version.*

**Your clients** shows differences in instructions, skills and MCP servers. Open a difference to compare versions. You can also [sync instructions and skills](docs/GUIDE.md#what-your-clients-do-not-have-in-common) using the newest version, the majority choice or a preferred client. Your original instruction files stay intact.

## Know everything about it

On **Projects**, each card shows the latest task and whether a session needs you. Open a project to see the details.

<table>
<tr><td width="82"><img src="docs/assets/bit/running.svg" width="56" alt=""></td><td><b>Who is working on it?</b><br>The <a href="docs/assets/running.png">Running map</a> connects sessions to their folders, worktrees, sub-agents, commands and changed files. See CPU and memory use, spot two sessions editing the same file or open the one waiting for an answer.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/searching.svg" width="56" alt=""></td><td><b>Where was that decided?</b><br>Press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on Mac) to <a href="docs/assets/search.png">search files, conversations and memories</a>. Use <kbd>Tab</kbd> to switch between this project and all projects. Groups rank by their best match, and the row you chose stays selected as results arrive.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/memory.svg" width="56" alt=""></td><td><b>What do the clients remember?</b><br>The <a href="docs/assets/memory.png">Memory graph</a> connects related notes. See which clients know each one, share a memory across the project or review conflicting notes.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/results.svg" width="56" alt=""></td><td><b>What did a session make?</b><br>Browse the project’s <a href="docs/assets/results.png">Results</a> or open them beside a session to see just its files. On a page or 3D model, select <b>Point</b>, click the spot and tell the agent what to change.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/costs.svg" width="56" alt=""></td><td><b>What does it cost?</b><br>Check <a href="docs/assets/costs.png">usage and costs</a> by model, folder or client. For supported plans, see what’s left, when the limits reset and whether you’re likely to run out early.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/storage.svg" width="56" alt=""></td><td><b>What takes so much room?</b><br>Old sessions, program versions and caches add up. See what is large, compress old sessions where the harness allows it, and clean up what nobody needs any more.</td></tr>
</table>

## Start with an app

Choose from [34 apps](docs/GUIDE.md#apps) for games, video, 3D, design, sound, documents and software. Each shows its instructions, skills, tools and required programs before you add it to a new or existing project. The animated previews respect your system’s reduced motion setting.

<picture>
  <source media="(max-width: 700px)" srcset="docs/assets/games.png">
  <img src="docs/assets/apps.png" width="100%" alt="Apps gallery with Sprite stacks, Browser games, 3D games and Pixel art">
</picture>

Try **Apps → Games → Browser games**. Play the preview, choose a client, then select **Create project**. You can start with one of the suggested requests or write your own.

> Make a small platform game with a double jump and three short levels.

<details>
<summary><b>Watch the 15-second setup demo</b> with sample data</summary>

![Choosing Browser games, playing the fox platformer preview and preparing the first request in a new project](docs/assets/demo.gif)

</details>

## Put agents to work

<table>
<tr><td width="82"><img src="docs/assets/bit/launch.svg" width="56" alt=""></td><td><b>Start a session</b><br>Pick <b>Run agent</b>, choose a client and describe the task. Attach screenshots or files, or continue a previous conversation. The session starts with the project’s rules, skills, check commands and tools.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/team.svg" width="56" alt=""></td><td><b>Run sessions side by side</b><br>Watch several terminals at once across projects. They keep running when you close the window. You can also <a href="docs/GUIDE.md#bring-in-sessions-from-other-places">bring in a session</a> from another window.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/apps.svg" width="56" alt=""></td><td><b>Improve the project setup</b><br>Choose <a href="docs/GUIDE.md#optimize-project">Optimize project</a> on the Overview. Ask a client to review instructions, suggest skills or find MCP servers. It proposes changes for you to review.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/tools.svg" width="56" alt=""></td><td><b>Share tools</b><br>Open <a href="docs/assets/mcp-market.png">MCP → Discover</a> to browse 91 built-in servers for searching code, reading documents, inspecting databases and more. They’re read-only and start on demand. You can also add your own servers and store their keys in the encrypted vault.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/terminal.svg" width="56" alt=""></td><td><b>Use Freehand</b><br>One Bash tool can handle files, search, commands and calls to your project’s MCP servers. The <a href="docs/assets/tools.png">Freehand map</a> shows which tools it replaces and which the client keeps.</td></tr>
</table>

## It gets better with the work

<p><img src="docs/assets/vision/grow.svg" width="100%" alt="Five steps, and somebody works on each of them. Your project takes in what is already there, drafts short rules and skills, tests them, keeps what helps, and works in every harness. On the last step, Bit has wings made of sessions, skills, documents, tools and rules."></p>

Open [Grown](docs/assets/grown.png) to follow a skill from its source to the project. Each row shows whether it’s a draft, in testing, published or left out. Open the row to see the evidence and test results.

<table>
<tr><td width="82"><img src="docs/assets/bit/working.svg" width="56" alt=""></td><td><b>From the work that was done</b><br>Fledgent finds the corrections that you keep giving, such as "always use pnpm here", and the test, lint and build commands that really passed.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/learning.svg" width="56" alt=""></td><td><b>From what you wrote</b><br>Add a README, a style guide or a whole folder. Fledgent drafts short skills from it on your computer and points to the exact lines.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/market.svg" width="56" alt=""></td><td><b>From what others know</b><br>Browse the most installed and fastest growing skills from <a href="https://skills.sh">skills.sh</a> and <a href="https://skillmd.com">SkillMD</a>, or those that fit your project. Each one is checked and graded on your computer before you install it with one click.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/testing.svg" width="56" alt=""></td><td><b>Test a skill</b><br>Select <b>Test</b> to have your client try short tasks with and without the skill. Compare the scores before and after. For a one-sentence rule, use <b>Publish</b> directly.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/done.svg" width="56" alt=""></td><td><b>Choose what happens automatically</b><br>Under <b>Auto learn</b>, turn on learning from sessions or documents independently. Fledgent can then update, publish and remove what it learns. Tests use your client’s plan. You can undo up to ten changes.</td></tr>
</table>

## Quick start

**[Download Fledgent](https://github.com/zrg-team/fledgent/releases/latest)** for Windows, macOS or Linux. Sign in to at least one supported client to run agents. The installer includes the runtime, so you can skip installing Python, Node.js and Git Bash. See the [installation guide](docs/GUIDE.md#install) for the right file for your system.

**To build from source**, install [Node.js](https://nodejs.org) (22.23.1 or later in the 22.x line, or 24.x) and [Rust](https://rustup.rs). Run these commands in the cloned repository to open Fledgent in your browser.

```sh
npm ci
npm run setup
npm start
```

**Just looking?** After `npm run setup`, run `npm run demo` to explore the sample projects shown here without touching your own.

### Open your first project

<table>
<tr><td width="82"><img src="docs/assets/bit/home.svg" width="56" alt=""></td><td><b>1. Pick a folder</b><br>Select <b>Choose project folder</b> on the welcome screen or <b>Add project</b> on the Projects page.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/team.svg" width="56" alt=""></td><td><b>2. Compare clients</b><br>For an existing project, <a href="docs/assets/setup.png">compare what each client knows</a>. Apply the suggested fixes together or select <b>See them all</b> to review individual differences.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/testing.svg" width="56" alt=""></td><td><b>3. Review the defaults</b><br><b>Stay in sync</b> and <b>Freehand</b> are on by default. This shares memory, instructions and skills across clients. <b>Tidy memories</b> is on for folders already in use. <b>Grow</b> is off. Change any of these before <b>Finish setup</b>, which adds a <a href="docs/GUIDE.md#files-added-to-your-repo">profile for each client</a>.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/launch.svg" width="56" alt=""></td><td><b>4. Start working</b><br>On the <b>Overview</b>, select <b>Run agent</b>, choose your client and select <b>Start session</b>. The terminal opens in <b>Sessions</b>.</td></tr>
</table>

### Desktop app

- In [0.16.0](CHANGELOG.md), the [icon beside the clock](docs/GUIDE.md#the-icon-beside-the-clock) stays when you close the window. Green means a session is working. Orange means one needs you. Select the session in the menu to return to it.
- The installed app checks for [new versions](docs/GUIDE.md#new-versions) when it opens. In **Notifications**, choose **Update**, then **Reload**. Terminal sessions keep running. **Settings → Update automatically** downloads updates in advance and still waits for you to reload.

To build your own installer, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and run `npm run desktop:build`. Self-built copies don’t update automatically.

### Command line

<details>
<summary><b>Show CLI examples</b></summary>
<br>

After building from source, run `npm link` once in the Fledgent folder. You can then use `fledgent` in any project.

```sh
cd my-project
fledgent init                   # register this project
fledgent sync                   # compare client instructions, skills and MCP servers
fledgent apps show browser-game # inspect the Browser games app
fledgent learn                  # learn from project sessions
fledgent docs add docs          # register a folder of documents
fledgent docs read              # draft skills from changed documents
fledgent docs test              # test drafts using the client plan
fledgent pending                # list proposed rules
fledgent adopt ID               # approve a rule by its ID
fledgent run --client claude    # start Claude Code with the project profile
```

[See all commands.](docs/CLI.md) The app and the messages of the commands are in English and Vietnamese.
</details>

## Your project stays yours

<table>
<tr><td width="82"><img src="docs/assets/bit/lock.svg" width="56" alt=""></td><td><b>Local search and storage</b><br>Fledgent searches files and conversations on your computer and keeps its data in <code>~/.fledgent</code>. There is no telemetry.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/memory.svg" width="56" alt=""></td><td><b>Shared memory</b><br><b>Stay in sync</b> gives the project’s clients a shared memory. Shared notes can reach each client’s provider. Automatic cleanup also sends notes to a client for comparison and uses its plan. Review these choices during <a href="docs/GUIDE.md#adding-a-project">setup</a> or change them later under <b>Auto learn</b>.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/rules.svg" width="56" alt=""></td><td><b>It keeps only what helps</b><br>Short rules and skills, command names, document paths and usage counts. A whole conversation is kept only when you compress it.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/key.svg" width="56" alt=""></td><td><b>No API key</b><br>Fledgent uses the subscription that you already have, through the harness on your computer. What it asks there itself, such as the test of a skill, is on your screen with every answer, and you can stop it. That harness still sends your prompts to its own provider, as it always does.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/back.svg" width="56" alt=""></td><td><b>You can always leave</b><br>Your files, your harnesses and your conversations stay where they are. Fledgent never changes your <code>CLAUDE.md</code> or <code>AGENTS.md</code>. It only adds a profile of its own and the skills that you install, and never commits for you.</td></tr>
</table>

[Read exactly what is stored, and what can leave your computer.](docs/PRIVACY.md)

> [!WARNING]
> Agents started through Fledgent run commands in your real project folder with your permissions. This is not a sandbox. Read each command before you approve it.

## FAQ

The team answers:

<table>
<tr><td width="82"><img src="docs/assets/bit/idle-violet.svg" width="56" alt=""></td><td><b>Is this another coding agent?</b><br>No. You keep the ones you have. Fledgent looks after what they all work on: your project, and everything that is known about it.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/weekend-orange.svg" width="56" alt=""></td><td><b>Do I have to change the way I work?</b><br>No. Go on in your terminal or editor as before. Fledgent finds the sessions that you have there and can learn from them. Start the next one from Fledgent, and it begins with everything that your project has learned.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/plug-white.svg" width="56" alt=""></td><td><b>Which harnesses does it work with?</b><br>Claude Code, Codex and OpenCode today. One of them is enough, and the list stays open for more. In the app, a harness is called a client.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/launch-mint.svg" width="56" alt=""></td><td><b>Will it make me faster?</b><br>That is what it is built for: less explaining, less repeating, less searching. We have not measured yet how much time, tokens or quality it brings, so we promise no number.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/rules-violet.svg" width="56" alt=""></td><td><b>What can change automatically?</b><br>Review your project’s switches under <b>Auto learn</b>. With <a href="docs/GUIDE.md#optimize-memories">automatic memory cleanup</a> on, only unresolved contradictions ask for a decision. Edits that risk losing information are skipped. You can restore earlier versions for 30 days. Even with learning off, Fledgent can add up to three check commands, each after two or more successful sessions and no recorded failure.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/memory-orange.svg" width="56" alt=""></td><td><b>How do I give Claude Code memory between sessions?</b><br>Write rules in <code>CLAUDE.md</code> yourself, or let Fledgent find them. It reads what your project already has, proposes rules and skills, and gives the ones that you approve to every session that it starts. Any other harness gets the same.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/costs-lime.svg" width="56" alt=""></td><td><b>What does it cost?</b><br>Nothing. Fledgent is open source under the MIT license. What your harness uses is billed by its provider as usual.</td></tr>
</table>

## Where this is going

<p><a href="docs/VISION.md"><img src="docs/assets/vision/levels.svg" width="100%" alt="Three levels of work, each higher than the one before. You write every line: typing, searching, fixing. You explain every task: prompting, checking, repeating. You lead the project: goals, decisions, results."></a></p>

First we wrote every line ourselves. Now we explain every task to an agent. The next step is to lead: you say where your project should go, you decide what matters, and you look at what came out.

We are on the way there, and not everything is built yet. The [vision](docs/VISION.md) tells one day with such a project, from the first look in the morning to what it learned by the evening.

## Find your way

| I want to | Read |
| --- | --- |
| set it up and see what every page can do | [Guide](docs/GUIDE.md) |
| do the same from the terminal | [Command line](docs/CLI.md) |
| know what it cannot do yet | [Known limits](docs/GUIDE.md#limitations) |
| know what is read, stored and sent | [Privacy](docs/PRIVACY.md) |
| know where this is going, and why | [Vision](docs/VISION.md) |
| know the rules it is built by, each with its reason | [Principles](docs/principles/README.md) |
| change something myself | [Contributing](CONTRIBUTING.md) |

## Join the team

You do not have to know all of it to help. Pick one:

<table>
<tr><td width="82"><img src="docs/assets/bit/asking.svg" width="56" alt=""></td><td><b>Tell us what still takes your time</b><br>Where do you still look after agents instead of working on your project? That is the most useful thing you can write to us.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/plug.svg" width="56" alt=""></td><td><b>Name the harness that you miss</b><br>The list stays open, and the next one could be yours.</td></tr>
<tr><td width="82"><img src="docs/assets/bit/language.svg" width="56" alt=""></td><td><b>Bring your language</b><br>Copy one folder, translate it and register it, and it appears in the app's language menu. <a href="CONTRIBUTING.md#languages">Here is how.</a></td></tr>
<tr><td width="82"><img src="docs/assets/bit/flag.svg" width="56" alt=""></td><td><b>Make one sentence come true</b><br>Seven sentences say when we are there. <a href="docs/VISION.md#we-are-there-when">Pick one of them</a>, and build a piece of it.</td></tr>
</table>

<p><a href="#quick-start"><img src="docs/assets/readme/closing.svg" width="100%" alt="Five Bits in different colors wave. The team is ready. You lead. Open your project, and say where it should go."></a></p>

<div align="center">

**A project should belong to the person who works on it.**<br>
If you think so too, give Fledgent a star. It helps others find it.

</div>

## License

[MIT](LICENSE). Fledgent includes code from these Microsoft projects, each under its own MIT license:
[SkillOpt](https://github.com/microsoft/SkillOpt), [SkillLens](https://github.com/microsoft/SkillLens), [Resource2Skill](https://github.com/microsoft/Resource2Skill) and [Freehand](https://github.com/microsoft/FreeHand) ([version and checksum](engines/freehand/UPSTREAM.md)). How it asks about memories goes back to [agentdream](https://github.com/mvplab-ai/agentdream) by mvplab-ai, which is under the MIT license as well ([origin and license](engines/memory/NOTICE.md)). The build writes notices for the bundled JavaScript libraries to `dist/NOTICES.txt`.

The names of the harnesses belong to their owners. Fledgent is an independent project and is not affiliated with them.
