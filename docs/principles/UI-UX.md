# UI/UX

People have Fledgent open all day. It should be clear at first sight, behave the same everywhere and with every client, and be a pleasure to use. See also [all principles](README.md).

## Overview shows the whole project at a glance

**Overview must summarize every part of the project in brief, plain language.** People should be able to see what the project contains, who is working on what, what has changed, what it costs and what needs their attention.

This lets people decide what to do next without opening every tab.

- Show the state of each part in a few words. For example, “8 of 10 tasks done, 1 blocked” tells people more than “10 tasks.”
- Keep the full details one click away.
- When a new feature adds something to a project, include it in Overview.

## Each thing has one place

What belongs to the whole computer is in the main menu. What belongs to one project is in its tabs, one flat row without groups.

**Why:** When both are mixed, nobody can tell whether a figure is for one project or for all of them.

- Facts about the whole computer, such as subscriptions and price lists, are not shown inside a project.
- A page opens on what the project has. Finding more is the second tab.
- A switch exists once. Other pages only show its state. There are three exceptions. What a project does by itself: **Auto learn** is at hand on every page, the **Overview** shows the same switches because the whole project is led from there, and the **Memory** tab has the two about memories. The optional features: also on the page that shows what they do, as on the tool map. And whether a project uses a server or skill: also in the list of the tool map, because the numbers there answer at once. The switches of the first two share one state (`features/grow/chosen.ts`), so they can never differ.
- An optional part of a project is a feature. It is off until somebody wants it, it stays visible while it is off, and it says there what it would bring. All of them are in one list (`features/features/useFeatures.ts`), which the **Features** page, **Auto learn** and the **Overview** share. A new one is an entry there and gets no tab of its own for being optional.

## The same thing looks the same everywhere

Pages that do the same kind of work are one design: the same rows, the same order, the same details, the same words.

**Why:** People learn a page once. A second look for the same thing confuses them.

- Shared parts are built once: `PageBar` for the row above a page, `components/shelf` for Skills and MCP, `components/canvas` for the maps, `components/details` for the panel on the right. The [list of parts](../../CONTRIBUTING.md#pages) says which one is for what. Change the shared part, and look at every page that uses it.
- Every map can be dragged, zoomed and put back, because people know best what they want to see side by side. Only the map of memories has a canvas of its own, because hundreds of dots move on it at once.
- Buttons in one row have the same height and style, and the most important one comes last.
- Orange means that something waits for the user or needs a look. The accent color is for the main button and for what works right now. Neither is decoration.
- What waits for the user says so. A quiet button becomes the main one, with a word such as **Review** and the number. In a card, the line that waits stands alone. A click leads straight to it.

## It works the same with every client

The pages are built around the project. They are named after what people look for, such as **Memory**, **Skills** or **Running**, and none of them is made for one client.

**Why:** People change the client, sometimes in the middle of a task. Nobody should have to learn the app again for that.

- The client is a choice or a label on the page. It does not decide which pages there are, what they are called, or where things are.
- What one client cannot do is said where people look for it, and the rest of the page stays as it is.
- When a client has to be chosen, the app suggests the installed one that most projects use. Between equal ones, it is the one that worked last on this computer. No client is the fixed first choice. If none is installed, nothing is chosen, and the page says so. `engines/app/src/clients/choice.rs` decides this for the page and for the commands.
- Only clients on this computer can be chosen. A filter also has those that have left something to look at. With a single one there is no question.
- Names, logos and order come from one list, also in texts. A page that shows three clients has to work just as well with one or with ten.
- The only exception is a conversation. It looks as it does in its own client, because people know it from there.

## Simple first, details beside it

A page starts with the few things that matter. The rest opens on a click in a panel on the right, and the page makes room for it.

**Why:** Too much detail makes it hard to see what matters. People who open the details still want to see where they are.

- The panel is as high as the page, and nothing of the page runs into it. What can be done with a map floats on the map, so no bar takes room from it.
- A map starts closed, with one line for each part, and **Details** opens all of it. Every fact is in the node that it belongs to, and each kind of resource has a node of its own.
- A dialog never opens on top of another one. It shows the content itself at once, and a list to choose from takes its place and leads back. A quick choice is a popover below its button, not a dialog. A button with only an icon has its name in a tooltip, also one that lost its words in a narrow window.
- Use plain words and short sentences. If a technical term needs explaining, do it where it first appears.

## Explain only what helps someone act

**Leave out helper text unless it helps someone choose, avoid a mistake or fix a problem.** If the next step is clear without the sentence, remove it.

- Let labels speak for themselves. **Most installed** already tells people how the list is sorted.
- Keep background details in the documentation. Avoid repeating them in footers and tooltips.
- Put a necessary explanation beside the choice, before the person acts. For example, say when removing a skill affects every project.

## Everything happens inside the app

Terminals, websites, pictures, films and 3D files open here and not in another window.

**Why:** Somebody who leads many agents should not have to look for the right window.

- Something unfinished is a row in its list, with its state. It gets no banner and no section of its own.
- Messages and long work are in one place, the notifications at the bottom left. No boxes float anywhere else. A message never covers the buttons at the foot of a page, and nobody is told about work on the page that shows it.
- Every click has a result that can be seen.
- A session that runs in another window looks here as it does there.

## It works in every window, theme and language

**Why:** In a large window with the default theme everything looks right, so nobody notices what breaks elsewhere.

- The desktop window can be 820 pixels wide. Check 820 to 950 pixels first, then 520 and 400, also with a panel open.
- A long list never turns into a row that scrolls sideways. It becomes a popover or a select. Only tabs may scroll.
- All colors come from the [variables of the theme](../../CONTRIBUTING.md#colors-and-themes). Look at everything new on a light theme as well.
- Every text exists in [each language of the app](../../CONTRIBUTING.md#languages), and none is written into the code. Look at the language with the longest texts.
- `tests/theme.test.mjs` and `tests/i18n.test.mjs` find colors and texts that were missed.

## Motion shows that something happens

Things glide to their place when an agent starts or finishes something, so people can follow it. When nothing happens, the page rests.

**Why:** The app should impress people, and it is open all day.

- Small figures, such as the icons of the projects, may always move. They share [one slow clock](FAST.md#what-rests-costs-almost-nothing).
- Nothing jumps. A card keeps its height while only its text changes.
- The computer's setting for reduced motion counts.

## Reading starts by itself, changing waits for a yes

Opening a project is enough to see its figures. A change to what it knows, the use of the plan and everything from outside wait for a click.

**Why:** Nobody should have to look for a scan button, and nobody should be surprised by a change.

- Reading calls no model and blocks no button. What is not known yet is shown as loading, never as 0.
- What can run by itself has a switch that is off at first. Once it is on, nothing waits for a click any more, and the buttons that do the same by hand move behind a closed **Advanced** line.
- Work that people start has no limit, and **Stop** is always there. Work that starts by itself always has one, to protect their plan.
- What comes from elsewhere is shown before it runs: the text of a skill, the command or address of a server, and everything in an app. A skill that failed a safety check is left out until somebody has read the warnings and agreed.
- Only a session of **Optimize project** may change the instructions, servers and skills of a project. Any other session can only note a rule after the user has corrected it. The rule waits for the user, or is published when they let the project learn from sessions by itself.
- As long as nothing is automatic, only one thing is added without a click: up to three check commands that have passed in at least two sessions and never failed.

## Every change can be taken back

**Undo** brings back what the project knew before, and everything that it knows shows where it came from.

**Why:** People let a project learn by itself only when a mistake is easy to find and easy to repair.

- Each rule and each skill leads to its source: the sessions, the lines of a document, or the site. An estimate is called an estimate.
- What the project learned by itself is marked **auto**. After an **Undo** it does not make the same change again.
- What cannot be undone asks first, each time, and says what goes and what stays. Compressing is offered before deleting.
- Nothing that belongs to a client is cleaned up by itself, and a session that is in use is never touched. The only exception is memories, once people have turned on **Optimize automatically**: it makes only changes that lose nothing, and each can be taken back for 30 days.
- **Automatic means that it decides.** With a switch on, people are asked only what nobody else can know, such as which of two contradicting memories is right. A guess is made and marked, what could cost something stays as it was, and everything that was made can be seen in one list and taken back there.

## A large change is shown before it is built

A redesign, or a new page whose look is open, begins as one HTML file in `docs/ui-concepts`, with sample data, the real icons and themes, and the main clicks working.

**Why:** People judge a look by seeing and clicking it, and in the real app it is hard to take back.

- The app changes only after the mock was agreed on. The real page is shown once more before it replaces the old one.
- What the mock leaves out is written down, so that nothing gets lost. A small fix needs no mock.
