# Tools that a model uses well

A model sees the names, the descriptions and the fields, nothing else. It pays for them in every session,
and it chooses in seconds. So a server is good when there is little to read and nothing to guess.

## Which tools

- Write down five requests as a user would type them. Then the calls that an agent needs for each. More
  than three or four for one request: a tool is missing or cut too small.
- One tool does a step that means something to the user: `find_order`, not `get_table` and `get_row`.
- Two to eight tools. Reading and changing stay apart, so that a client can ask before a change.
- No tool that does "anything": no free SQL, no free command, no free address.

## Names, texts, fields

- A verb and a thing: `search_notes`, `add_event`. The same word for the same thing in all tools.
- The description: what it does, when to use it, what comes back, what it does not do. Two or three
  sentences. Name the tool that comes before or after it.
- Every field has a type, limits and an example. A list of choices is better than free text. Few fields
  that must be there, sensible values for the rest.

## Answers

- Short, as text that a person could read. Names and dates, not ids and seconds since 1970. An id only
  when the next call needs it.
- A limit, and at the end: "34 more. Use a longer phrase."
- An empty answer says what to try next. An error too: "There is no note X. Use search_notes."
- Errors go back as an answer with `isError: true`. An error that is thrown away helps nobody.

## Safe

A model can be led by a text it has read: a web page, a mail, a note. So a server never trusts a value
only because "the agent" sent it.

- Folder, database and account are set by the user when the server starts. A field can only choose
  something inside of them. Check the real path after following links.
- SQL gets values as parameters. Open a database for reading only when nothing is to be changed.
- Never build a command from a field. If a program must run, its name is fixed and values are separate
  arguments, without a shell.
- An address: only https, only the hosts that are needed, and no redirect to another one.
- Before something is deleted, sent or paid, a first call shows what would happen, and the second one
  names it exactly.
- Keys come from the environment, never from a field, and never appear in an answer or an error.
- Give a request to another service a time limit, and do not ask more often than its rules allow.

## The protocol

- With stdio every line on standard output is a message. One `console.log` breaks the client.
- It starts within a second or two. Slow work waits for the first call.
- It ends when standard input closes.
- The current package for JavaScript is `@modelcontextprotocol/server`, version 2. Many examples still
  show `@modelcontextprotocol/sdk`, version 1: another name, other imports, fields as a plain object
  instead of `z.object`. Documentation: https://ts.sdk.modelcontextprotocol.io/v2/
- In Python it is `mcp` from the same people. Look up its current version before you write.
