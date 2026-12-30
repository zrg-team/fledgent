# Connecting it to an agent

`mcp.mjs add servers/NAME` writes the server into `.mcp.json` of the project:

```json
{ "mcpServers": { "notes": { "command": "node", "args": ["servers/notes/server.mjs", "notes"] } } }
```

In **Fledgent**, it then appears on the MCP tab of the project. The user reads the file and turns it on
there. After that it works in every session of this project that Fledgent starts, with each client.

Sessions that are started elsewhere need it in the settings of their client:

<!-- clients -->

Commands and file names of these programs change. When one does not work, or your client is not in the
list, look into its help. Most have a command `mcp` or a part of their settings with that name, and all
of them need the same: a name, the command and its arguments.

## A key

The user sets it as an environment variable before the client starts. In `.mcp.json` only its name
stands: `"env": { "WEATHER_KEY": "${WEATHER_KEY}" }`. The server ends with a clear message when it is
missing, and never prints it. A file with a key in it does not go into Git.
