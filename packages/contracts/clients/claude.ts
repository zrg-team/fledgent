import type { ClientFile } from './types'

/** Twelve lines around the middle. As one path, because a list shows this mark many times. */
const rays = Array.from({ length: 12 }, (_, i) => {
  const at = (from: number) =>
    [Math.sin, (a: number) => -Math.cos(a)]
      .map((side) => (12 + from * side((i * Math.PI) / 6)).toFixed(2))
      .join(' ')
  return `M${at(10.5)}L${at(2.5)}`
}).join('')

/** It calls some of its tools by another name on the screen. */
const shown: Record<string, string> = {
  Edit: 'Update',
  MultiEdit: 'Update',
  NotebookEdit: 'Update',
  Grep: 'Search',
  Glob: 'Search',
  WebFetch: 'Fetch',
  WebSearch: 'Web Search',
  Task: 'Agent',
}

/**
 * Recorded from the tool list that version 2.1.358 sent to a local stand-in for its model API, with
 * and without the options below. AskUserQuestion, the plan mode tools and PowerShell come from its
 * tools reference, because they are not offered in a session without a terminal.
 *
 * Read stays. A tool that is taken away counts as forbidden there, and Claude in Chrome only uploads files
 * that the session may read, see "Upload files to web pages" in code.claude.com/docs/en/chrome. Without it
 * every upload failed, also of files in the project, and /add-dir did not help.
 */
const replaced = [
  { task: 'files', names: ['Write', 'Edit', 'NotebookEdit'] },
  { task: 'find', names: ['Glob', 'Grep'] },
  { task: 'commands', names: ['Bash', 'PowerShell', 'Monitor'] },
  { task: 'web', names: ['WebFetch'] },
  { task: 'worktrees', names: ['EnterWorktree', 'ExitWorktree'] },
] as const

export const claude = {
  id: 'claude',
  name: 'Claude Code',
  logo: rays,
  color: { dark: '#22a68a', light: '#0f8a6d' },
  profile: '.claude/agents/{name}.md',
  program: 'claude',
  run: {
    models: ['fable', 'opus', 'sonnet', 'haiku'],
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
  resume: '--resume',
  keepsServersFor: 'project',
  // Alt+V
  picture: '\x1bv',
  packs: true,
  guide: { delivery: 'append', names: ['CLAUDE.md', 'AGENTS.md'], around: true },
  memory: {
    page: 'https://code.claude.com/docs/en/memory',
    writes: true,
    command: '/memory',
    list: true,
    folder: true,
  },
  freehand: {
    // The name of its own one.
    bash: 'Bash',
    replaced,
    kept: [
      { task: 'read', names: ['Read'] },
      { task: 'websearch', names: ['WebSearch'] },
      { task: 'agents', names: ['Agent', 'ListAgents', 'SendMessage', 'TaskStop', 'Workflow'] },
      { task: 'ask', names: ['AskUserQuestion'] },
      { task: 'plan', names: ['EnterPlanMode', 'ExitPlanMode'] },
      { task: 'schedule', names: ['CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup'] },
      { task: 'findings', names: ['ReportFindings'] },
      { task: 'loader', names: ['ToolSearch'] },
    ],
    skill: 'Skill',
    off: {
      tools: { flag: '--disallowedTools', names: replaced.flatMap((x) => x.names) },
      strict: { names: ['Skill'], args: ['--strict-mcp-config'] },
    },
  },
  look: {
    signs: { ask: '❯', say: '●', step: '●', result: '⎿' },
    head({ act, tool }, given) {
      const [, server, name] = /^(?:mcp__)?(.+?)__(.+)$/.exec(tool) ?? []
      return {
        name: server ? `${server} - ${name} (MCP)` : (shown[tool] ?? tool),
        given: act === 'mcp' || given === tool ? '' : given,
      }
    },
    brackets: true,
    sums: true,
    tells: true,
    opens: true,
    style: {
      '--tk-code': 'var(--if-dark, #b1b9f9) var(--if-light, #4a58d8)',
      '--tk-works': 'var(--if-dark, #d77757) var(--if-light, #b4532f)',
      '--tk-turns': 'tkPulse 1.2s steps(1) infinite',
      // A wrapped command continues under the opening bracket.
      '--tk-hang': '4',
      '--tk-result': '3',
    },
  },
} as const satisfies ClientFile
