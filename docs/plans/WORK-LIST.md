# Plan: one list of what is finished, waits or went wrong

In a project, the user sees in one place what is finished, what waits for a decision and what went wrong. Today this is spread over the notifications, Running, Grown and Sessions.

**State:** 30 December 2026. There is a mock, [overview-work-ui-mock.html](../ui-concepts/overview-work-ui-mock.html), which is a changed copy of the Overview. Nothing of it is in the app. It is built when the user agrees.

## What exists today

"Kept" says whether the entry is still known after the app was closed.

### Waits for the user

| Entry | Comes from | Seen today in | Kept | A click | The button |
| --- | --- | --- | --- | --- | --- |
| A session asks something | `look.state` of a terminal, `state` of a session in another window | Notifications (only sessions in the app), Sessions, Running, Overview | Yes | Opens the session | Answer |
| A skill or rule is ready | `waysOf`, `growingOf`: `ready` | Grown, Overview | Yes | Opens it in Grown on the map | Publish, for all of them |
| A draft has no test yet, or its test was cut off | the same: `asks`, `failed` | Grown, Overview | Yes | Opens it in Grown on the map | Test |
| A draft is older than the project | the same: `old` | Grown, Overview | Yes | Opens it in Grown on the map | None, it has to be looked at |
| The clients differ. With **Sync instructions** only where the rule would guess | `sumUp` | Overview: Your clients, Instructions, the switch **Sync instructions** | Yes | Opens the differences in Your clients | Solve those with one right side. On Instructions: Sync, which turns the rule on |
| Memories that not every client knows | `apartOf`, while `sync.share` is off | Overview: Memory, the switch **One shared memory**; Memory | Yes | Opens the switch in the Memory tab, as the user asked for | None, the switch is there |
| A client has an older version, or somebody edited its file | `profiles[client].state` | Overview | Yes | Opens the client | Update |
| A memory that no client reads | `reach: 'lost'` | Memory, Overview | Yes | Opens Memory on the map | None |
| Suggestions for the memories. With **Optimize automatically** only contradictions | `waitsIn` | Overview: Memory, the switch; Memory, notifications | Yes | Opens them in the Memory tab | None |

### Went wrong

| Entry | Comes from | Seen today in | Kept | A click | The button |
| --- | --- | --- | --- | --- | --- |
| A session stopped with an error | `ended.code`, without `stopped` | Notifications, Sessions | Yes | Opens the session | Continue |
| Work of Fledgent failed: learning, reading documents, testing, comparing memories | `LiveRun.ended.how`, `documents.error`, `documents.halted`, `sleepError` | Notifications, a line on its page | Yes | Opens the source on the map, with the reason and what the client said | Try again |
| The history could not be read | `settings.error` | A message above the page | Yes | Opens Sessions on the map | Try again |
| A command of a session fails again and again | `signs`: `loop` | Running | While it runs | Opens the session | None |
| Two sessions change the same file | `signs`: `clash` | Running | While they run | Opens the session | None |
| An MCP server has a problem | `issue` of a route | Overview, inside MCP servers | Yes | Opens it on the map | Try again |
| An app misses parts | `standing()` | Apps, Overview | Yes | Opens it on the map | Repair |

### Finished

| Entry | Comes from | Seen today in | Kept | A click | The button |
| --- | --- | --- | --- | --- | --- |
| A session has finished its work | `working` → `idle` while nobody looked | Notifications, Sessions | **No**, only while the window is open | Opens the session | None |
| Skills were published after their test | `events`: `growDocuments`, `growSessions`, `growRules` | Notifications, History, Grown | Yes | Opens them in Grown on the map | Undo |
| Skills were left out | `evaluation` | Notifications, Grown | Yes, the last test | Opens them in Grown on the map | None |
| Memories were tidied up | `tidied` | Notifications, Memory | Yes, the last time | Opens Memory on the map | Undo |

### Stays where it is

- **The answer to a click of the user**, such as "Saved" or "Copied": the user has seen it. It stays a short message.
- **What is about the whole computer** (storage, costs): it belongs to no project and stays in the notifications.
- **The folder of the project is gone:** the page already says so above everything else, because nothing else works then.
- **A new result:** the node Results is right below, with a picture.
- **Skills that could be cleaned up:** advice, and nothing stops without it.
- **The context of a session is almost full:** its client takes care of that.

## Where it goes

The node Running of the Overview becomes **Work**. It already has the sessions, it is the place where the map shows what happens now, and the results come right after it. So there is no new node, no new page and no panel.

1. **Went wrong**, in red, and then **waits for you**, in orange. The first five are in view.
2. **Working now**, as before. A session that asks something is only in the first part.
3. **Finished**, as one line with a number. A click opens it. "Mark all as seen" empties it.

- **One line for each kind.** With 41 skills it is still one line, and its button publishes all of them.
- **A click stays on the map.** It opens the thing where it is, and only a session opens as a session.
- **The button at the top** says "2 went wrong · 11 wait for you" and leads to the node. Today it opens up to four nodes at once.
- **With everything automatic on**, only questions of sessions and differences between clients are left, and what went wrong.
- **The notifications stay**, because they are for all projects. A message about a project leads to its line in this list.

## What is needed for it

- One function that makes the list from what the page has already.
- The service has to note when a session has finished its work, so that it is still known after a restart.
- The time of the last look, and what was marked as seen, for each project. Both are kept in the data folder and do not count as a change of the project.
