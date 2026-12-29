import { bashNames, freehandServer, type Client, type RouteTool } from '@fledgent/contracts'

const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'"
const word = (text: string) => (/^[\w@%+=:,./-]+$/.test(text) ? text : quote(text))

export const toolsCommand = (server: string) => 'freehand mcp tools ' + word(server)

export const callCommand = (server: string, tool: string, args: Record<string, unknown>) =>
  ['freehand mcp call', word(server), word(tool), quote(JSON.stringify(args))].join(' ')

/** The name under which a client shows an MCP tool to its model. */
export function nativeName(client: Client, server: string, tool: string) {
  const [a, b] = [server, tool].map((x) => x.replace(/[^\w-]/g, '_'))
  return client === 'opencode' ? a + '_' + b : 'mcp__' + a + '__' + b
}
export const bashTool = (client: Client) => nativeName(client, freehandServer, bashNames[client])

/** Placeholder values for the arguments that a tool requires. */
export function sampleArgs(tool: RouteTool) {
  const value = (type: string) =>
    type === 'number' || type === 'integer'
      ? 1
      : type === 'boolean'
        ? true
        : type === 'array'
          ? []
          : type === 'object'
            ? {}
            : '…'
  return Object.fromEntries(tool.args.filter((x) => x.required).map((x) => [x.name, value(x.type)]))
}

/** Joins arguments the way they are typed in a shell. */
export const commandLine = (args: readonly string[]) => args.map((x) => (x ? word(x) : "''")).join(' ')

const resumes: Record<Client, string> = {
  claude: 'claude --resume ',
  codex: 'codex resume ',
  opencode: 'opencode --session ',
}
/** Goes on with a session, in any terminal. */
export const resumeCommand = (client: Client, key: string) => resumes[client] + key
