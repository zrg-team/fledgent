import { z } from 'zod'
import type { Agent, Client } from './index'

/**
 * The MCP server that carries the one Bash tool into every client. All of them show it in front
 * of the tool, so it is short: `mcp__fledgent__Bash`, `fledgent_bash`.
 */
export const freehandServer = 'fledgent'
/**
 * What the tool is called in each client, as in engines/freehand. Claude Code calls its own one
 * Bash. In Codex it is exec_command and in OpenCode shell, but those take other arguments and can
 * start PowerShell, so a model would use this one in the wrong way under their names.
 */
export const bashNames: Record<Client, string> = { claude: 'Bash', codex: 'bash', opencode: 'bash' }

/** Whether the sessions of an agent get Freehand. They do until the user turns it off. */
export const usesFreehand = (a: Pick<Agent, 'settings'>) => a.settings.freehand !== false

/** Work that a Bash command does just as well, so the client's own tool is removed. */
export type ReplacedTask = 'files' | 'find' | 'commands' | 'web' | 'skills' | 'worktrees'
/** Work that stays with the client, because Bash cannot do it or the client cannot let go of it. */
export type KeptTask =
  | 'websearch'
  | 'agents'
  | 'ask'
  | 'plan'
  | 'schedule'
  | 'findings'
  | 'loader'
  | 'extras'
  | 'image'
  | 'patch'
  | 'helpers'

type Tools<T> = readonly { task: T; names: readonly string[] }[]

/**
 * Recorded from the tool list each client sent to a local stand-in for its model API, with
 * and without the options below: Claude Code 2.1.358, Codex 0.180.0 and OpenCode 2.6.7.
 * AskUserQuestion, the plan mode tools and PowerShell come from the Claude Code tools
 * reference, because they are not offered in a session without a terminal. Codex offers
 * other tools to GPT-6 models than to GPT-5.5, and this list has both.
 */
export const nativeTools: Record<Client, { replaced: Tools<ReplacedTask>; kept: Tools<KeptTask> }> = {
  claude: {
    replaced: [
      { task: 'files', names: ['Read', 'Write', 'Edit', 'NotebookEdit'] },
      { task: 'find', names: ['Glob', 'Grep'] },
      { task: 'commands', names: ['Bash', 'PowerShell', 'Monitor'] },
      { task: 'web', names: ['WebFetch'] },
      { task: 'skills', names: ['Skill'] },
      { task: 'worktrees', names: ['EnterWorktree', 'ExitWorktree'] },
    ],
    kept: [
      { task: 'websearch', names: ['WebSearch'] },
      { task: 'agents', names: ['Agent', 'ListAgents', 'SendMessage', 'TaskStop', 'Workflow'] },
      { task: 'ask', names: ['AskUserQuestion'] },
      { task: 'plan', names: ['EnterPlanMode', 'ExitPlanMode'] },
      { task: 'schedule', names: ['CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup'] },
      { task: 'findings', names: ['ReportFindings'] },
      { task: 'loader', names: ['ToolSearch'] },
    ],
  },
  codex: {
    replaced: [{ task: 'commands', names: ['exec_command', 'write_stdin'] }],
    kept: [
      { task: 'websearch', names: ['web_search'] },
      {
        task: 'agents',
        names: [
          'spawn_agent',
          'list_agents',
          'send_message',
          'followup_task',
          'wait_agent',
          'interrupt_agent',
          'list_agent_models',
        ],
      },
      { task: 'image', names: ['view_image'] },
      { task: 'patch', names: ['apply_patch'] },
      {
        task: 'helpers',
        names: [
          'exec',
          'wait',
          'sleep',
          'curr_time',
          'tool_search',
          'request_user_input_async',
          'send_message_to_user_async',
          'list_mcp_resources',
          'list_mcp_resource_templates',
          'read_mcp_resource',
        ],
      },
    ],
  },
  opencode: {
    replaced: [
      { task: 'files', names: ['read', 'write', 'edit', 'patch'] },
      { task: 'find', names: ['glob', 'grep'] },
      { task: 'commands', names: ['shell'] },
      { task: 'web', names: ['webfetch'] },
      { task: 'skills', names: ['skill'] },
    ],
    kept: [
      { task: 'websearch', names: ['websearch'] },
      { task: 'agents', names: ['subagent'] },
      { task: 'ask', names: ['question'] },
      { task: 'extras', names: ['execute'] },
    ],
  },
}

/**
 * What removes the replaced tools for one session. The runner passes these and the Freehand
 * page shows them, so the page cannot describe options that are not in use. Codex plugins
 * are off because they can bring in MCP servers that do not go through Freehand.
 */
export const isolation = {
  claude: [
    '--disallowedTools',
    nativeTools.claude.replaced.flatMap((x) => x.names).join(','),
    '--strict-mcp-config',
  ],
  codex: ['--disable', 'shell_tool', '--disable', 'unified_exec', '-c', 'features.plugins=false'],
  // `edit` also covers write and patch. `list` and `bash` are the names in older versions.
  opencode: {
    ...Object.fromEntries(
      ['read', 'edit', 'glob', 'grep', 'list', 'bash', 'shell', 'webfetch', 'skill'].map((name) => [
        name,
        'deny',
      ]),
    ),
    [freehandServer + '_' + bashNames.opencode]: 'ask',
  },
}

/**
 * Version 2 of OpenCode only: it turns off every MCP server except the one of Freehand, wherever it
 * was set up. An entry that only says `enabled: false` is not enough there, because it replaces the
 * whole entry and is then left out as incomplete.
 */
export const openCodePolicies = [
  { action: 'mcp.use', resource: '*', effect: 'deny' },
  { action: 'mcp.use', resource: freehandServer, effect: 'allow' },
]

/** One tool of an MCP server, reduced to what a Bash command needs. */
export const RouteTool = z.object({
  name: z.string().min(1).max(256),
  description: z.string().max(300),
  args: z
    .array(z.object({ name: z.string().max(128), type: z.string().max(32), required: z.boolean() }))
    .max(64),
})
export type RouteTool = z.infer<typeof RouteTool>
