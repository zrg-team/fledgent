# Session handoffs

[Task #43](tasks-ui-mock.html#handoff-task) · [Generate a handoff](tasks-ui-mock.html#generate-handoff) · [Handoff store](tasks-ui-mock.html#handoffs) · [Use in a live session](tasks-ui-mock.html#handoff-run)

**One session owns one current Markdown file.** A task can show handoffs from many sessions. A session can have several runs, and each new readable compact replaces the previous summary in the same file. A handoff keeps progress, unresolved decisions, next steps and relevant paths.

The interactive mock uses sample data in memory. Reloading resets the examples. No client, real terminal, file write, database or model call is involved.

## Start from a task or the store

| [Task details and Manage](tasks-ui-mock.html#handoff-task) | [Project handoff store](tasks-ui-mock.html#handoffs) |
| --- | --- |
| ![Task 43 has two handoff files with a New run button on each row](handoff-task.png) | ![The store lists one current file per source session with links to the session and tasks](handoff-picker.png) |

Task #43 opens with three sessions and two files. **Surface unanswered sessions** owns `s-106.md`. **Count unanswered sessions** owns `s-099.md`. The third session has no handoff yet.

[Edit task #43 in place](tasks-ui-mock.html#inline-edit) or [watch the interaction](task-inline-edit.gif). Click the title, description, tag or a checklist line to type directly. Use the chips to change status, priority or owner. The board and task Markdown update immediately. Press **Escape** while typing to revert the field. Editing a task leaves its session handoffs intact.

- Choose the **session name** to open that session. The arrow beside it indicates a link. The session ID resolves it even when two sessions have the same name.
- Choose the **filename** to inspect its Markdown and local metadata. Choose the **summary** to review the note, edit its text or manage its links.
- Choose **New run** on any row to open the existing launcher with that handoff. The source name, client, session ID, run number and applicable task appear above the editable first message. Pick a client and start. The source session stays open.
- The task list passes the selected task into the new run. The store uses a single eligible linked task when unambiguous. With several linked tasks, no task, or Tasks disabled, a launch from the store uses the handoff alone. Opening a task first makes the association explicit.
- **All project handoffs** opens the same store as **Handoffs** at the bottom of the project’s **Sessions** list. Search by session name, ID, task, file or content. The store remains available with Tasks disabled.

## Generate and update

| [Generate handoff](tasks-ui-mock.html#generate-handoff) | [Start a new run](tasks-ui-mock.html#handoff-task) |
| --- | --- |
| ![Generate for a missing file, update a current one or attach a file already in the store](handoff-generate.png) | ![The existing launcher identifies the source session and lets the user choose a new client](handoff-launch.png) |

Try **Generate handoff → Verify the reply badge → Generate**. The task gains `s-098.md`. Choose **Update** for the same session. The file count stays at three. **Add to task** reuses a file from another session without regenerating it.

In task #44, session `s-107` has two runs. The example initially has a handoff covering Run 1. Updating from Run 2 replaces the body and source run reference in `s-107.md`. Both runs still share that one file. To see a simulated client update, open the active session and choose **Finish sample run**. This fixture supplies a completed summary. A real client may finish a run without producing one.

### What happens when a compact arrives

1. Resolve the source project and stable session identity. Use the source turn or a monotonic session sequence to order summaries. Arrival time cannot determine freshness.
2. Accept a completed, readable summary newer than the last accepted one. Ignore duplicates, delayed older summaries, empty payloads and failures. An opaque compaction marker cannot replace readable text.
3. Replace the current content, source run, covered position, display name and timestamp in the same file. Preserve the task references, run references and record of previous uses. Refresh all views of that file. Keep any unsent input and already launched messages unchanged.
4. The new summary supersedes earlier summary edits. A copied excerpt explicitly included in task Markdown is a snapshot. A newer compact never rewrites that task file.

## Storage and identity

The proposed local path is `~/.fledgent/handoffs/<project-key>/<session-id>.md`, under Fledgent’s [per-user data directory](../../../engines/app/src/home.rs). A client rename or a change to the task folder does not move the handoff. The mock uses short, project-unique Fledgent session IDs. A production implementation needs stable, filename-safe IDs that distinguish client namespaces.

The session name is a display field. Use the current title when available and the stored name as a fallback. A missing session leaves the file readable and its source link unavailable. Never substitute another session with the same name. [Live sessions](../../../packages/contracts/live.ts) distinguish the client resume key from a terminal. [Stored sessions](../../../packages/contracts/storage.ts) can outlive their terminal.

An illustrative `s-106.md` contains the following fields.

```markdown
---
title: "Surface unanswered sessions"
client: "Claude Code"
session: s-106
session_name: "Surface unanswered sessions"
source: s-106/1
sequence: 1
saved: 2026-12-30T12:00:00.000Z
tasks: ["~/Projects/atlas-demo/.tasks/t-043.md"]
linked_runs: []
used_in_runs: []
---

# Surface unanswered sessions

## Next step

Confirm when sessions stay pinned, then link each one to its last question and verify the count.

## Context

Waiting sessions are grouped at the top of the list. The link to the last question and the count still need checking.

## Open question

Should waiting sessions stay pinned when the project changes?

## Files

- src/sessions/list.ts
```

Keep private IDs and paths out of the destination message. Use atomic file replacement and compare the source position again before committing a write. Keep the last valid file if the write fails. Read metadata from the project’s handoff folder and load individual bodies on demand. The sample project uses simple filenames for tasks. A real task reference needs the folder identity as well.

## Bring a handoff into another run

The session toolbar, Running and Results share the **Handoff** action. [Try the Claude Code example](tasks-ui-mock.html#handoff-run). The receiver can search by session name and review a source that shares the same test file.

- **Keep with run** adds a reference in `linked_runs`. This works with finished runs and leaves the terminal untouched. **Remove from run** removes only that reference.
- **Insert as draft** uses the existing terminal. An insertion or a launch records the destination in `used_in_runs`. Insertion alone cannot prove a message was sent.
- **Hand off this run** prepares the current session’s summary. **Save with a task** can link it locally or explicitly publish a snapshot in task Markdown. **Keep with other runs** makes the same file available on several runs.

## How to prepare the draft

Reuse a readable client summary when available. Add later user corrections, relevant paths, verified checks and remaining questions. Otherwise draft from a bounded selection of visible conversation items. With no transcript, allow a manual note. Never infer success from the presence of a command or file.

Compaction is background context for this design. Opening Handoff never requests it. There is no separate control or requirement to modify the source conversation. The prototype uses prepared samples and visible messages.

## Inserting a draft into an existing session

Fledgent's [sendTo helper](../../../apps/ui/src/features/terminals/send.ts) pastes a message and then submits it. Handoff needs only the paste. Use the receiving client's existing [terminal input](../../../apps/ui/src/components/TerminalScreen.tsx) and exact terminal ID. Never fall back to the last session in the folder.

| Destination condition | Behavior |
| --- | --- |
| Open and able to accept text | Recheck the exact session and empty input immediately before inserting a single multiline draft. Focus that terminal. |
| Already contains typed text | Preserve it. Explain why insertion stopped. Allow copying or choosing another session. |
| Waiting for an answer or permission | Keep that prompt untouched. Do not treat the handoff as the answer. |
| Closed, external, or uncertain input state | Offer copy or a new session. Do not inject keystrokes into an unknown terminal. |
| Different branch or worktree | Show the difference before use. A text note cannot transfer uncommitted changes. |

The mock knows its own input buffers. A real PTY may not expose the client's draft or distinguish its editor from a prompt. Verify support for each client and version before allowing automatic placement. When uncertain, use an explicit copy and manual paste. Never submit on the user's behalf.

## Client evidence

The linked sources explain what a client might provide. They do not establish that a particular installed version or terminal exposes a summary to Fledgent.

| Client | What the client can report | Portable result and design consequence |
| --- | --- | --- |
| Claude Code | [`/compact` accepts optional focus instructions](https://code.claude.com/docs/en/commands). [PostCompact](https://code.claude.com/docs/en/hooks#postcompact) distinguishes manual and automatic compaction and supplies `compact_summary`. | The strongest direct integration candidate. With a supported, explicitly enabled hook, capture the text for this session and present it for editing. A boundary without the hook payload only proves compaction happened. A one-line `/recap` is too short to assume coverage. |
| Codex | [CLI commands](https://developers.openai.com/codex/cli/slash-commands) distinguish `/compact` from an idle `/recap`. In the [app server](https://developers.openai.com/codex/app-server), `thread/compact/start` acknowledges a request and `contextCompaction` reports a lifecycle with an ID. The documented [PostCompact input](https://developers.openai.com/codex/hooks#postcompact) adds a turn ID and trigger. | None of those completion signals promise a readable summary. [Local compaction code](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact.rs) can construct summary text. [Remote Responses compaction](https://developers.openai.com/api/docs/guides/compaction) can produce encrypted state. Use a conversation draft unless this exact operation returned usable text. Never forward an encrypted item as a prompt. |
| OpenCode | [V2 compaction](https://opencode.ai/docs/compaction) accepts `POST /api/session/{id}/compact`, schedules work at a safe point and supports request IDs. Follow the [API events](https://opencode.ai/docs/api) through completion or failure. An HTTP success alone is insufficient. | Summary mode produces structured text and can keep recent turns separately. Verify the installed interface exposes the completed text. Native provider mode may produce an opaque item tied to its provider and model. Ignore speculative background summaries. Probe V1 and V2 separately. |

Fledgent launches terminal clients. Check which interface owns the source session before relying on events. A completion marker can identify a point in the conversation even when it carries no text.

### Other products and protocols

- [Amp Handoff](https://ampcode.com/news/handoff) asks for the next goal, selects relevant context and lets the user edit a draft. Put the next action above the context. A review handoff and a coding handoff from the same conversation should differ.
- [VS Code custom agents](https://code.visualstudio.com/docs/agent-customization/custom-agents#handoffs) illustrate transitions between planning, implementation and review. Draft and confirmation behavior varies by host. Fledgent can provide a consistent review before a new client starts.
- The [Agent Client Protocol prompt-turn specification](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v1/prompt-turn.mdx) separates a compaction ID and status from optional summary content. A capable adapter could assemble chunks by ID and publish only a completed result. A protocol migration is unnecessary for the first release.

## Where this fits in Fledgent

The following observations come from local `main` at `4771581`.

- The [conversation contract](../../../packages/contracts/terminal.ts) represents compaction as `{ kind: 'compact' }`. [Item](../../../apps/ui/src/features/terminals/Item.tsx) renders a marker. There is no portable summary field on that row.
- The [Claude reader](../../../engines/live/src/clients/claude/talk.rs) excludes `isCompactSummary` from user requests and emits a boundary. The [Codex reader](../../../engines/live/src/clients/codex/talk.rs) emits a marker for `compacted`. The [OpenCode reader](../../../engines/live/src/clients/opencode/talk.rs) opens client-owned storage read-only and handles two schema generations. Keep that ownership boundary.
- [Pane](../../../apps/ui/src/features/terminals/Pane.tsx) owns a live terminal, [StoredPane](../../../apps/ui/src/features/terminals/StoredPane.tsx) displays a saved conversation, and [StartAgent](../../../apps/ui/src/features/terminals/StartAgent.tsx) already accepts a first task and a client. Reuse these surfaces. Send the reviewed message through a fresh launch, with no foreign resume key and no “continue last” selection.
- The [existing first-task limit](../../../packages/contracts/terminal.ts) is 8,000 characters. Count the assembled message, including separators and file references, before launch. Require editing when over the limit. Never silently drop the user's latest correction.
- [Freehand's internal compaction](../../../engines/freehand/freehand/runtime/compaction.py) already separates completed work, constraints, decisions and next steps. This is a useful checklist for the draft. Its private state belongs to that runtime.

## Checks before implementation

Verify the proposed behavior with each supported client and mode, including a client with no hooks. Test with two projects, a corrected decision, a failing check, one pending question and a test secret. Measure time to an editable draft and count omitted corrections, invented test results, extra model calls, leaked text, overwritten input and duplicate launches.

Exclude hidden reasoning, credentials, permissions, raw logs and attachments by default. Review imported output as untrusted reference text. The destination keeps its own tools and approvals. A local note can contain sensitive information even when it never enters Git.

The mock tests navigation, storage choices and draft placement with sample data. It does not verify installed clients, filesystem durability, or model quality.
