# Fast

People have Fledgent open all day beside working agents. It should feel instant, and cost almost nothing while nobody touches it. The limits, the measurements and a checklist are in [PERFORMANCE.md](../PERFORMANCE.md). See also [all principles](README.md).

## Measure, then do less, then use a faster language

In this order, for every change that is meant to make something faster.

**Why:** A faster language only makes unnecessary work cheaper.

- The old and the new version are measured in turns, with the same made-up data and mixed work. A single easy request has led to wrong advice before.
- A change that breaks one of the [budgets](../PERFORMANCE.md#budgets) needs a reason or a fix.
- A trial that brought nothing is [written down](../PERFORMANCE.md#what-was-tried-without-gain) with its numbers, because somebody will have the same idea again.

## What rests costs almost nothing

**Why:** A slow click costs once. What runs while nobody looks costs all day.

- Something is read again when there is a reason: somebody opens the project, a session ends, a document is saved. The clock is only the fallback.
- A minimized window asks for nothing and draws nothing. Animations without an end share one slow clock. Where many things move at once, the graphics card moves them while somebody is there.
- Waiting is the work of a program of less than 1 MB, never of a large one. A program that answers questions ends by itself when nobody asks any more.

## Only what is visible costs something

The cost depends on what is on the screen, never on how much there is.

**Why:** People have hundreds of sessions, logs of 600 MB, and terminals that run for days.

- Long lists draw only the rows in view, and what the reader looks at never jumps.
- A conversation is read in parts. A terminal keeps the picture of its screen and a fixed number of rows.
- A large part of the app is loaded when somebody opens it.

## Nothing waits for slow work

A page shows at once what is known, and marks the rest as loading.

**Why:** When one list waits, the whole app seems to hang.

- Slow work runs in a program of its own and holds up no other question.
- A question that is asked again and again gets only what has changed. A file is read again only when its time or its size is different.
- No list and no save waits for the folder of a project, because its drive can be away. Only a session does, and only for its own project.
