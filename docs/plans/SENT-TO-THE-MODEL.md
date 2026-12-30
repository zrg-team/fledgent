# Plan: what a client sends to its model

For a session, the user can see the instructions, tools and messages that its client sends, and what has changed since an earlier version of the client.

**State:** checked on 30 December 2026. There is a mock, [requests-ui-mock.html](../ui-concepts/requests-ui-mock.html), and nothing in the app. It is built when the user agrees.

## What the clients record

Checked with the installed versions, by names, counts and sizes. No request was sent and no text was copied.

| | Claude Code 2.1.358 | Codex 0.180.0 | OpenCode 2.6.7 |
| --- | --- | --- | --- |
| Each request | Yes | No. The start, and what is added later | No |
| Its own instructions | Yes | Yes | **No** |
| Tools with descriptions and inputs | Yes | Yes | **No** |
| Instructions of the project, skills | Yes | Yes | Yes |
| Messages | Yes | Yes | Yes |
| Where | `api-request`, `api-request-shape` and `api-request-blob` in the log of the session | `session_meta.base_instructions`, `additional_tools`, messages of the role `developer` with their kind, `turn_context`, `world_state` | `instruction_state` and `instruction_blob` in the database, `session_message` |
| Seen since | 2.1.332, the oldest log here | 0.178, and the tools since 0.180, in 81 of 95 sessions | 2.0.30, the oldest session here |

- **Claude Code** writes a request as a change of the one before: `base` names it, `keep` says how many of its messages stay, and `tail` has the hashes of the new ones. The texts are in `api-request-blob`. In 43,229 requests no `base` was missing, so each one can be put together again.
- **Codex** compresses its logs after about a week. Those were not looked at, and only the ones that are still plain.
- **Codex** can also print what it would send, without a call: `codex debug prompt-input`. That is not needed as long as the log has it.
- **OpenCode** keeps the parts that it adds to its instructions, but not its main instructions and not its tools. `opencode debug agents` does not print them either.

## What may be kept for the comparison

Only what the client itself brings along, and never messages.

- **Claude Code** marks it itself: the system parts 0 and 1 have the cache scope `global`, which means that they are the same for everybody. Part 2 has the folder and the name of the user in it, so it is never kept. Tools whose name starts with `mcp__` are not its own.
- **Codex:** `base_instructions` when its `provenance` is `model`, and the tools of the namespaces that are not an MCP server.
- **A check before anything is kept:** a text with the home folder or the name of the user in it is left out. In 19 versions, no part that may be kept had one.
- **Loaded later is not new.** Clients load some tools only when they are needed. A tool that is missing in one of two versions is therefore named as "not compared", and never as removed.

## How fast it is

The logs of Claude Code have 10.1 GB here, and the largest one 1.1 GB. All lines with a request in the largest one are found in 0.6 s, because everything else is skipped without being read as JSON. So nothing is prepared in advance: the log is read when somebody opens the view, and a text only when its row is opened.

## Where it lives

In a panel beside the session, opened by a button in the header of the session, in the same place as its results.

- It is always about one session, so it is no page of its own.
- The header is the same for a session in the app, in another window and from an earlier day. One button covers all of them.
- The comparison of versions is the second half of the same panel, because the question comes up when a session behaves differently than before.

## How it would be built

- A trait method in `src/clients/<id>.rs` of `engines/live`, which already reads these logs. A client that answers nothing gets the sentence that it does not record this.
- Three questions: the list of requests, the parts of one request with their sizes, and the text of one part.
- What looks like a key is covered until the user clicks on it. The rules for that exist already: `mask` in `engines/scan/src/text.rs`.
- The tools and instructions of each version are kept once per client and version in the data folder.
