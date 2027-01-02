<p><img src="assets/vision/hero.svg" width="100%" alt="Work on your project, not on your agents. A team of Bits in different colors works on one project, and a pointer with the name You leads it. The project has documents, rules, knowledge, skills, tools, sessions, requests, results, files and costs. Below it are Claude Code, Codex, OpenCode and the next one."></p>

# Vision

**Work on your project, not on your agents.**

Agents write code, run tests, make films and build 3D models. They are fast, and every month there are better ones. But look at your day. You explain the project again. You look for the chat in which something was decided. You watch limits, carry notes from one harness to the next, and read long answers to find out whether the work is any good. The agents do the work, and you look after the agents.

We want to turn that around. **You lead your project, and agents work for it.** The project knows everything about itself, and it gets better with all the work that is done on it. Agents are its employees, and harnesses and models are the tools that they work with. All of them come and go. The project stays, and it is yours.

> A **harness** is the program around the model, such as Claude Code or Codex. It decides what the model gets to see, which tools it has and what is remembered. In the app and in the [guide](GUIDE.md) it is called a client. This page says where Fledgent is going, and the guide explains what it does.

## One level higher

<p><img src="assets/vision/levels.svg" width="100%" alt="Three levels of work, each higher than the one before. You write every line: typing, searching, fixing. You explain every task: prompting, checking, repeating. You lead the project: goals, decisions, results."></p>

First we wrote every line ourselves. Now we explain every task to an agent and check every answer. The next step is to lead: you say where your project should go, you decide what matters, and you look at what came out.

So we do not ask how to keep more agents busy. We ask **what you no longer have to do**:

| What takes your time now | What it should be like |
| --- | --- |
| Explaining the project at the start of every session | Whoever starts to work on it already knows it |
| Correcting the same mistake again and again | You say it once, and it holds for everybody |
| Finding out what was done, and why | One look shows what is finished, what is going on and what waits for you |
| Watching limits, and starting again in another harness | The work goes on, and you do not have to be there |
| Trying out which skills and tools are worth it | They are tested, and only what helps stays |
| Reading long answers | You look at the result, and point at what should change |

What stays with you is what nobody can do for you: goals, decisions and good taste.

## What a project is

<p><img src="assets/vision/definition.svg" width="100%" alt="An entry in a dictionary. Project, noun, yours. The first meaning, a folder with code, is crossed out. The second one: everything about your work that you own and can see. It learns, gets better, and works in any harness."></p>

You can only lead what you can see. A project used to be a folder with code. Here it is everything about your work that you own and can see, and there is no part of it that you cannot ask about:

| Your project | What you can always find out |
| --- | --- |
| **Files and documents** | What is in it, and what has changed? |
| **Rules** | How do we want things done, and where does each rule come from? |
| **Knowledge** | What have we learned and decided, and which harness knows it? |
| **Skills** | What can it do, and does each skill really help? |
| **Tools** | What may it use, who is it connected to, and how much does that add to every request? |
| **Sessions** | Who is working right now, and what was asked, done and answered before? |
| **Requests** | What does a harness tell the model, word for word, and what is different since its last update? |
| **Results** | What came out of the work, and what does it look like? |
| **Costs** | How many tokens did it take, and how much of my plan? |

All of it has one home, on your computer, and it is yours like your code. An agent starts with what your project knows, and what it learns stays when it leaves.

## You see everything

<p><img src="assets/vision/inside.svg" width="100%" alt="An iceberg. Above the water is what a harness shows you: a short chat. Below it is the rest of your project: system prompt, tool descriptions, instructions, memories, MCP servers, skills, sub-agents, commands, old conversations, caches, tokens and cost."></p>

**Whatever a model is told about your project, you can read it.** Today you see a chat, and the rest stays out of sight. In 40 sessions on one computer, the system prompt and the descriptions of the tools alone came to between 65,000 and 106,000 characters in a request, before anybody had typed a word. And it keeps changing: in four weeks, 7 of 18 updates of Claude Code changed what it tells the model about its own tools.

Most of this is already on your computer, in files that hardly anybody opens. Fledgent turns on the light: everything in one place, plain words first, the original text one click away. And because it is your project, you can change what you see. Turn a server off, correct a memory, delete an old conversation.

No agent works in secret either. Every run is on the screen, also one that Fledgent started itself.

## You are never locked in

<p><img src="assets/vision/switch.svg" width="100%" alt="On the left, the project is in pieces: Claude Code, Codex and OpenCode each hold a part of it, with files of their own. On the right it is whole, and a task moves from one harness to the next while the project stays."></p>

**No harness holds your project back.** Today, each one keeps a piece of it, and what one has learned, the next one does not know. In Fledgent, rules, knowledge, skills, tools, sessions and results have one place that is not part of any harness.

| When this happens | Your project |
| --- | --- |
| You reach the limit of your plan, or a harness is down | goes on in another one, in the middle of the task |
| A better harness comes out | is known to it on the first day |
| An update changes how a harness works | keeps its rules, and you see what is different |
| You end a plan | loses a tool, and nothing else |
| You cannot decide between two harnesses | gets both results, and you keep the better one |

Every harness gets the same instructions, rules, knowledge, skills and tools, each in the form that it understands best. If the work is worse after a switch, the reason may be the model, but never something that was left behind. This has to be measured, not claimed.

<details>
<summary>How harnesses split one project: three examples</summary>

| | Claude Code | Codex | OpenCode |
| --- | --- | --- | --- |
| **Instructions** | `CLAUDE.md`, or else `AGENTS.md` | `AGENTS.md` | `AGENTS.md`, or else `CLAUDE.md` |
| **Memory** | A folder of notes for each project | One notebook for all projects | None of its own |
| **Skills** | `.claude/skills` | `.agents/skills` | `.opencode/skills`, `.claude/skills` and `.agents/skills` |
| **MCP servers** | `.mcp.json` | `.codex/config.toml` | `opencode.json` |
| **The tool that runs commands** | `Bash` | `exec_command` | `shell` |
| **Conversations** | Log files in `~/.claude` | Log files in `~/.codex` | A database |

</details>

## You say it once

<p><img src="assets/vision/grow.svg" width="100%" alt="Five steps, and somebody works on each of them. Your project takes in what is already there, drafts short rules and skills, tests them, keeps what helps, and works in every harness. On the last step, Bit has wings made of sessions, skills, documents, tools and rules."></p>

**The longer you work on your project, the better it gets.** To *fledge* means to grow the feathers you need to fly. Everything you work with can become a feather of your project: a session, a skill, a document, a tool, a rule, and whatever else your work brings.

1. **It takes in** what is already there, on your computer and without a model.
2. **It drafts** short rules and skills, and each one shows its source.
3. **It tests.** You approve the rules. A harness that you are signed in to solves short tasks without and with each new skill.
4. **It keeps** what helps. A longer list of instructions does not make the work better, so a skill without a gain is left out.
5. **It works** with it in every harness. The work brings new context, and the next round begins.

You can take each step yourself, or turn on automatic learning and watch.

After a year, it is like leading a team that was there from the start. It is quickly ready for a new kind of work, such as a video, a slide deck or a part for a 3D printer, and it tells you when you are needed. By then, what your project has learned is worth as much as its code. And it is yours in the same way.

## One day with your project

This is the day we are working towards:

<table>
<tr><td width="82"><img src="assets/bit/wake.svg" width="56" alt=""></td><td><b>8:30</b><br>You open your project. One look tells you what was finished while you were away, what it cost, and which two decisions wait for you.</td></tr>
<tr><td width="82"><img src="assets/bit/flag.svg" width="56" alt=""></td><td><b>9:00</b><br>You decide, and you say what you want to reach today: visitors should find their orders at once. You do not explain how the shop is built, what was agreed on, or what went wrong last time. Everybody who works on it already knows.</td></tr>
<tr><td width="82"><img src="assets/bit/lunch.svg" width="56" alt=""></td><td><b>12:10</b><br>While you eat, one harness reaches the limit of your plan. The work goes on in another one, because you have allowed that, with the same rules, the same tools and everything that is done so far. When you come back, it is one line on the page.</td></tr>
<tr><td width="82"><img src="assets/bit/results.svg" width="56" alt=""></td><td><b>14:00</b><br>You look at the new page and click the button that is in the wrong place. "Further up, and in our green." That is all it takes.</td></tr>
<tr><td width="82"><img src="assets/bit/searching.svg" width="56" alt=""></td><td><b>15:40</b><br>One answer surprises you. You read what the model was told about your project, find a rule that no longer fits, and correct it once, for everybody.</td></tr>
<tr><td width="82"><img src="assets/bit/testing.svg" width="56" alt=""></td><td><b>18:00</b><br>You go home. Your project has learned something today: it has drafted a skill from the day's work, a test shows that it helps, and so it stays.</td></tr>
<tr><td width="82"><img src="assets/bit/sleep.svg" width="56" alt=""></td><td><b>Tomorrow</b><br>Whoever works on your project starts with that. You start with your next idea.</td></tr>
</table>

## We are there when

1. You say what you want to reach, and do not have to think about which agent, harness or model does it.
2. One look at your project tells you what is finished, what went wrong, and what waits for you.
3. One click answers any question about it, even "What did the harness just tell the model?"
4. You never correct the same thing twice, and every rule and every skill can say where it came from, and whether it helps.
5. The harness changes in the middle of a task, and nobody can tell from the result. One that came out this morning knows your project by noon.
6. You can leave any harness, and Fledgent as well, and your project loses nothing.
7. Somebody who has never heard of a harness gets a film, a website or a part for a 3D printer, and only has to say what should change.

## Who it is for

For people who want to get further with their project, and not to become experts in looking after agents. They let agents work every day, often several at once, and they want to use the plan that they already have. Many of them write software. Others make a film, have a website checked or build a model for a 3D printer, and should not have to know what a prompt is.

## What will never change

- **You lead.** Fledgent takes work off you, and never the decision. What is yours to decide waits for you.
- **No API key.** Fledgent uses the subscription that you already have.
- **No favorite harness.** Fledgent and its pages are built around your project. They work the same with every harness, and a new one can join the others.
- **Looking changes nothing.** Conversations, requests and memories are read where they are, on your computer. Looking at them sends nothing and calls no model.
- **Your files stay yours.** What you write or approve here is a file that you can read, edit and take with you, and you choose where it is. In your project folder Fledgent adds only its own profile, the skills that you install and the files that you want to have there. It never changes the `CLAUDE.md` or `AGENTS.md` of a project, never overwrites a profile that you edited, and never commits for you.
- **You can go back.** What your project has learned shows its source and can be taken back. What cannot be undone asks first.
- **No claim without a measurement.** The effect on your time, on token use and on the quality of the work has not been measured, so we promise no number.

And this is what Fledgent is not:

- **Not another agent, and not another harness.** The ones that you pick do the work, with their own account, model and approval prompts.
- **Not a cloud service.** There is no Fledgent account, no server that gets your data, and no telemetry.
- **Not a sandbox.** Agents run commands in your real project folder with your permissions.

## How we judge an idea

The first question is always the same: **what does somebody no longer have to do because of it?** An idea without an answer is not built, however clever it is.

Then it has to do at least one of these:

- It shows you something about your project that a harness keeps out of sight.
- It makes your project less dependent on any one harness.
- It helps your project learn, and you can see that it did.

And all of these have to be true:

- It needs no API key.
- It is not made for one harness. If one of them cannot do it, the page says so.
- They can see where something came from, and take it back.
- It does not ask for attention. What the app can find out by itself should not need a button.
- It is a pleasure to use, and stays clear, fast and quiet when the app is open all day.

If one of these is missing, the idea changes before it is built.

## Come and build it

Pick one of the seven sentences under [We are there when](#we-are-there-when), and help to make it true. The [principles](principles/README.md) say how we build, and [CONTRIBUTING.md](../CONTRIBUTING.md) shows where everything is.

Your code has always been yours. Let us do the same for the rest of your project, so that you can get on with it.
