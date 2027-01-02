# Focused on the vision

The [vision](../VISION.md) in one sentence: people lead their project, and agents work for it. The project belongs to them. No client hides anything about it, no client holds it back, and it learns and gets better. These rules keep us on track. See also [all principles](README.md).

## People work on their project, not on their agents

Fledgent is there so that people get more done, one level higher: they set goals, decide, and look at results. What does not help with that is not built.

**Why:** Agents are the team of a project, and looking after them is work that nobody asked for. A function that only keeps agents busy adds to that work, and makes the app larger as well.

- Before you start, say what people will no longer have to do. Then say how: it shows something that a client keeps out of sight, it makes the project less dependent on any one client, or it helps the project learn. The other questions are under [How we judge an idea](../VISION.md#how-we-judge-an-idea).
- A page first shows what is finished, what waits for a decision and what went wrong. How an agent did it comes after that.
- Texts and pictures put the project in the center, and the person who leads it. An *agent* is somebody who works for the project, and never the project itself.

## No feature needs an API key

Fledgent uses the subscription that people already have, through the agents on their computer. A feature that needs a key is not built.

**Why:** The people we build for have a subscription, not an API account.

- As much as possible runs on the computer, without a model.
- Before a model is used, the page says about how many questions it takes. Every call is on the **Cost** page, under **Used by Fledgent itself**.
- Each client keeps its own account, model and approval prompts. Fledgent approves nothing for them.

## Nothing about a project stays hidden

What a client stores, sends, connects to and can do belongs on the screen, for every client in one place.

**Why:** It is their project. People can only trust and correct what they can see.

- It is taken from what is really there: the log, the settings, the running program.
- Plain words come first, and the original text is one click away. When one client tells less than the others, the page says so.
- It is shown from where the client keeps it. Fledgent makes no second copy.

## No run is hidden

Every run of an agent is shown in **Sessions** and on the **Running** page of its project, whichever client it is and whoever started it. That includes the runs that Fledgent starts itself, such as the test of a skill.

**Why:** It is their project and their plan. People should always know who is working on what.

- A line of progress is not enough. People can open the run, read what was asked and answered, and stop it.
- Only one place in the code asks a client, and it writes down each question and answer. So no new feature can forget to show its run.

## The project stands above agents and clients

Rules, memories, skills, tools, sessions and results belong to the project. An agent works for it, and a client is the tool that the agent works with. When one of them goes, the project loses nothing.

**Why:** Agents, clients and models keep changing. People can only change with them when nothing is lost.

- What a client has no place for, Fledgent keeps and tells to the sessions that are started from Fledgent.
- Each client gets things in the form that it understands best. The same tool is called `Bash` in Claude Code and `bash` in Codex, because under the names of their own tools a model would use it in the wrong way.
- A client loses a tool of its own only when a Bash command does the same work.
- Whether the quality stays the same is measured with the same task in each client. Until then, nobody claims it.

## Every feature works with every client

No feature is built for Claude Code, Codex or any other client alone. It works with all of them, and with the next one.

**Why:** Nobody knows which client will be the best one next year. If Fledgent depended on one of them, every project in it would depend on it too.

- A new feature is planned for every client from the start. If one of them cannot do it, the page says so.
- What is special about a client has [a file of its own](CODE.md#each-job-is-done-in-one-place). A new client is then a new file, and no feature has to change.
- Texts say *your client* or *every client*, and do not list the names again and again. A name is an example, or marks what is true for this client only.
- The pages follow the same rule: [It works the same with every client](UI-UX.md#it-works-the-same-with-every-client).

## The project learns from everything, and keeps what helps

Sessions, documents, skills, tools and rules count the same, and the list stays open. Only what helps stays.

**Why:** A project that learns only from chats is a much smaller idea. And a longer list of instructions does not make the work better.

- Every new skill goes the same way: draft, test, add. The client solves short tasks without and with it. One click starts the test, and a skill that helps is added by itself.
- A project has at most 12 skills. When it learns by itself, a skill without a gain is stopped, and one that people added stays.
- Texts and pictures show all kinds of context, and sessions are only one of them.

## People get a result that they can look at

A page, a film or a 3D model: what came out of the work opens right in the app.

**Why:** Only somebody who sees a result can say what should change.

- A click on the place that should change goes to the session together with the request.
- An [app](../../CONTRIBUTING.md#apps) makes a project ready for one kind of work with one click, without a key or an account. It promises only what its skills really do.

## People's data and files stay theirs

There is no Fledgent account, no server of ours and no telemetry. Conversations are read where they are, and the `CLAUDE.md` and `AGENTS.md` of a project are never changed.

**Why:** Conversations hold code, plans and private notes. And the files of a project are read by everybody who works there, also without Fledgent.

- What people write or approve is a file that they can read, edit and take along without Fledgent: instructions, rules and skills. They choose where it is.
- The database in `~/.fledgent` has copies, queues, counters and secrets, and nothing that exists only there and that somebody would miss. Fledgent keeps as little as it can. It keeps a whole conversation only when people compress the session, and what it asks a client itself for a week at most.
- Into a project it writes only its own profile, the skills that people install there, and the files that they have chosen to keep there. What it learns by itself stays on this computer until somebody shares it, because a file that changes without anybody having touched it can stop an update from source control. Before others can see a file, it is searched for keys and passwords. Fledgent never overwrites a profile that somebody edited, and never commits. A setting of a client is changed only after a click.
- Saving a key for an MCP server is off at first, and a saved key is encrypted. The passwords and tokens of the clients are not read.
- Fledgent itself uses the network only when somebody opens or chooses something that needs it. There is one exception: the installed app asks GitHub for a new version each time it is opened, because a repair that nobody hears of helps nobody. A page that needs the network, like the CI runs on **Running**, asks only while it is open, and has a switch. What is stored and sent is in [PRIVACY.md](../PRIVACY.md), and a change to it goes there in the same step.
