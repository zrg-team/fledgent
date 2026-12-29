# Connecting it to an agent

`mcp.mjs add servers/NAME` writes the entry for Claude Code into `.mcp.json` of the project:

```json
{ "mcpServers": { "notes": { "command": "node", "args": ["servers/notes/server.mjs", "notes"] } } }
```

- **Fledgent**: the server appears on the MCP tab of the project. The user reads the file and turns it on
  there. It then works in every session of this agent.
- **Claude Code** asks once whether it may use a server from this file.
- **Codex**: `codex mcp add notes -- node C:/full/path/servers/notes/server.mjs C:/full/path/notes`
- **OpenCode**: in `opencode.json`:
  `{ "mcp": { "notes": { "type": "local", "command": ["node", "servers/notes/server.mjs", "notes"] } } }`

Commands and file names of these programs change. When one does not work, look into its help.

## A key

The user sets it as an environment variable before the client starts. In `.mcp.json` only its name
stands: `"env": { "WEATHER_KEY": "${WEATHER_KEY}" }`. The server ends with a clear message when it is
missing, and never prints it. A file with a key in it does not go into Git.
