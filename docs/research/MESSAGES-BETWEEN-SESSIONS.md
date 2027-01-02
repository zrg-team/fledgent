# Messages between sessions: what each client can do

**[Task t-046](../../.tasks/t-046.md) · 2 January 2027**

[Open the mock](../ui-concepts/messages-ui-mock.html)

> This page is from before the feature was built. What the app does now is in [Built](#built). How to use it is in the [guide](../GUIDE.md#messages-between-sessions).

## Result

All three clients have a way in that is not typing. It is better than typing in every case that was tried: an open approval stays open, a busy session is not disturbed in the middle of a step, and nothing is mixed with what the user types.

| | Claude Code 2.1.358 | Codex 0.180.0 | OpenCode 2.6.7 |
| --- | --- | --- | --- |
| **Way in** | Inbox of the session | `codex queue` | `synthetic` message in its API |
| **While it works** | Read between two tool calls of the same turn | Waits for the end of the turn, then a turn of its own | Read at the next step |
| **While it is ready** | Starts a turn by itself | Starts a turn by itself, after about 3 s | Starts a turn by itself |
| **While an approval is open** | Stays open, read after the user's answer | Stays open, read after the user's answer | Stays open, read after the user's answer |
| **After the session has ended** | Not tried | Kept, arrives when the session is continued | Not tried |
| **Who the model thinks it is from** | Another session, not the user | The user, so the text has to name the sender | Not typed by the user |
| **How official it is** | Page in the documentation, but not the form of the message | Only in `codex queue --help` | In the API description of the program and in its repository |

Typing into the terminal stays the fallback, and only through `message` in `engines/app/src/clients/dialog.rs`. In one trial a blind paste with Enter answered a dialog that had just opened.

## How it was tried

On Windows, with the real clients, a home folder made for the trial, and a stand-in for the model. So nothing was paid, and no session of the user was touched. What a real model does with such a message is not known yet.

## Claude Code

**Typed while it works.** The text is queued and read between two tool calls of the same turn. The log says `origin: human`, and the model is told that the user sent it. So typing passes an agent off as the user.

**Inbox.** Source: [Cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging), read on 2027-01-02. It needs version 2.1.224, on Windows 2.1.234.

- Hooks, Bash commands and MCP servers of a session get `CLAUDE_CODE_MESSAGING_SOCKET` and `CLAUDE_CODE_MESSAGING_TOKEN`. Freehand runs as such a server, so it has both.
- First comes the line with the token, then the message. The first line is documented. The form of the second is not: it was found in the debug log of the client, and can change with any version.
- There is no receipt. Whether it arrived has to be read in the log of the session, where it is `origin: peer`.
- The model reads that another session sent it, that the user did not type it, and that it cannot give more rights.
- Only programs of the session itself know the token. So the Freehand process of the **receiver** has to hand the message over. The token is a secret: it is never stored, logged or shown.
- It drops a message that is repeated within a short time, and slows down a sender that writes too often. At most 50 wait. So a message without a trace in the log has not arrived, and is not sent again blindly.
- The user can refuse or hold such messages with the setting `crossSessionInbound`. Then the sender has to be told.

**Channels** are not usable: they are a research preview and need a flag that turns protection off.

## Codex

**Typed while it works.** It is shown as “Messages to be submitted after next tool call”, and read in the same turn.

**Queue.** `codex queue --thread KEY --message TEXT`. Source: the help of the installed version on 2027-01-02. It was not found in the documentation on the web. The [app server](https://developers.openai.com/codex/app-server) also has `turn/steer`, and its schema has an experimental `thread/queue`, which can list and delete.

- It worked for sessions that Fledgent started, and for one in a plain terminal.
- The log marks it as written by the user (`provenance: user`). So the text itself has to say who wrote it, and learning has to recognize it.
- `--resume` must not be used: it would open an ended session by itself.

## OpenCode

**Typed while it works.** It counts as written by the user, and is read at the next step.

**Synthetic message.** `opencode api POST /api/session/KEY/synthetic`. Source: the API description of the installed version, and [AGENTS.md](https://raw.githubusercontent.com/anomalyco/opencode/dev/AGENTS.md) in its repository, both read on 2027-01-02.

- An `id` prevents that the same message arrives twice. `description` is what the window shows. Waiting messages can be listed, changed and deleted.
- It worked for a session in a plain terminal: the window showed the label and the answer.
- **It does not work for sessions that Fledgent starts.** They run with `--standalone`. The command then starts a second server, a turn runs there, and the window shows nothing. Until the address of the private server can be found, these sessions need the fallback, with a text that names the sender.

## Built

The user decided on 2 January 2027: only sessions that are open in Fledgent take part, there is no limit until the user sets one, and the feature has a whole page like the others. The mock still shows the earlier proposal.

- **Claude Code** uses its inbox, and **Codex** `codex queue`. **OpenCode** gets the text typed, because its private server cannot be found. So would any client that Fledgent does not know better.
- Nothing is handed over before the other session is free. So no message arrives in the middle of a turn, although two of the clients could do that.
- A message counts as delivered when its ID is in the log of the client.

Tried on Windows with the built app, the real clients and a stand-in for the model:

| | Result |
| --- | --- |
| **Every pair of clients in both directions, and two sessions of each client** | All messages and answers arrived once, both with the shell of the client and with Freehand |
| **The other session works** | Waits, and arrives after the turn |
| **An approval is open** | Waits. The text “1 yes, go on” did not answer it |
| **The user has begun to write** | Nothing is mixed. OpenCode gets the message when the field is empty, the other two beside the text |
| **The session has ended** | The sender is told so, and **Continue that session** delivers it |
| **Turned off** | Nothing is sent, and the sender is told so |

Two problems showed only with the real clients. A message that Codex sent to OpenCode arrived but counted as unsure, because Codex does not pass on where the database of OpenCode is. And Freehand told the agent to stop the process that delivers the messages.

## What the mock shows

Its bar at the bottom leads to each scene and is not part of the app. The screens are those of the app on 2 January 2027, with these additions:

- **Setup:** a sixth card, off at first.
- **Features:** one more card. **Show messages** opens all messages of the project, with the limit.
- **Sessions:** one line above the terminal with the message that matters most: one at the limit, then one that waits, then the newest. It opens to show all of them. The names lead to the other session. The button with the plug turns messages off for the project, which stops everything that waits.
- **List of sessions:** a small sign with the number of messages that wait. It is orange only at the limit.

Things to try: answer the question in **Waiting** (type `1` and Enter) and the message arrives. In **Sender**, open the line and continue the session that has ended.

It leaves out:

- The Overview, its map and **Auto learn** as they look with the new entry. They read the same list, but were not checked.
- Messages that were refused because of a secret, or by a setting of the client.
- What `freehand sessions` and `freehand send` print in full, and what they say while the feature is off.
- Searching or clearing old messages, and projects with hundreds of them.
- The choice in the setup is not carried over to **Features**.

## Not tried

- macOS and Linux with the real clients. On Linux, the tests with stand-ins pass for all three. For macOS, the code only compiles.
- Codex in its sandbox on Windows: no command starts there on the computer of the trial. A test only takes away the right to write, and the command then says what to do.
- Sessions that skip approvals.
- Real models. Nobody knows yet how often they write, or whether they write when it does not help.
