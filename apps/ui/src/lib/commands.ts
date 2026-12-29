import { clientFacts, freehandServer, type Client, type RouteTool } from '@fledgent/contracts'

const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'"
const word = (text: string) => (/^[\w@%+=:,./-]+$/.test(text) ? text : quote(text))

export const toolsCommand = (server: string) => 'freehand mcp tools ' + word(server)

export const callCommand = (server: string, tool: string, args: Record<string, unknown>) =>
  ['freehand mcp call', word(server), word(tool), quote(JSON.stringify(args))].join(' ')

/** The name under which a client shows an MCP tool to its model. */
export function nativeName(client: Client, server: string, tool: string) {
  const [a, b] = [server, tool].map((x) => x.replace(/[^\w-]/g, '_'))
  return clientFacts[client].toolName(a, b)
}
export const bashTool = (client: Client) =>
  nativeName(client, freehandServer, clientFacts[client].freehand.bash)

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

/** Goes on with a session, in any terminal. */
export function resumeCommand(client: Client, key: string) {
  const { program, resume } = clientFacts[client]
  return commandLine([program, resume, key])
}
