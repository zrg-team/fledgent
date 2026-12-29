import type { Client, ViewRow } from '@fledgent/contracts'

export type StepRow = Extract<ViewRow, { kind: 'step' }>
type Act = StepRow['act']

/** The signs that each client puts in front of a request, a text, a step and its result. */
export const signs: Record<Client, { ask: string; say: string; step: string; result: string }> = {
  claude: { ask: '❯', say: '●', step: '●', result: '⎿' },
  codex: { ask: '›', say: '•', step: '•', result: '└' },
  opencode: { ask: '', say: '', step: '', result: '' },
}
/** Claude Code calls some of its tools by another name on the screen. */
const claude: Record<string, string> = {
  Edit: 'Update',
  MultiEdit: 'Update',
  NotebookEdit: 'Update',
  Grep: 'Search',
  Glob: 'Search',
  WebFetch: 'Fetch',
  WebSearch: 'Web Search',
  Task: 'Agent',
}
const codex: Record<Act, string> = {
  run: 'Ran',
  edit: 'Edited',
  read: 'Read',
  search: 'Searched',
  web: 'Searched',
  agent: 'Spawned',
  skill: 'Used',
  plan: 'Updated Plan',
  ask: 'Asked',
  mcp: 'Called',
  wait: 'Waited',
  other: 'Called',
}
const opencode: Record<Act, [string, string]> = {
  run: ['$', ''],
  edit: ['←', 'Edit'],
  read: ['→', 'Read'],
  search: ['✱', 'Search'],
  web: ['%', 'WebFetch'],
  agent: ['◉', 'Task'],
  skill: ['→', 'Skill'],
  plan: ['☰', 'Todos'],
  ask: ['?', 'Question'],
  mcp: ['⚙', ''],
  wait: ['⚙', 'Wait'],
  other: ['⚙', ''],
}

/** The first line of a step: its sign, the name of the tool, and what it was given. */
export function headOf(client: Client, { act, label, detail, tool }: StepRow) {
  // A label is often the purpose of a command. The client shows the command.
  const given = act === 'run' ? (detail ?? label) : label
  const [, server, name] = /^(?:mcp__)?(.+?)__(.+)$/.exec(tool) ?? []
  const args = given === tool ? '' : given
  if (client === 'codex') return { sign: signs.codex.step, name: codex[act], args: given }
  if (client === 'opencode') return { sign: opencode[act][0], name: opencode[act][1], args: given }
  return {
    sign: signs.claude.step,
    name: server ? `${server} - ${name} (MCP)` : (claude[tool] ?? tool),
    args: act === 'mcp' ? '' : args,
  }
}
/** A client sums up steps in a row that only look something up. */
const quiet: Act[] = ['read', 'search', 'mcp', 'plan', 'wait']
export const isQuiet = (client: Client, { act }: StepRow) => client !== 'opencode' && quiet.includes(act)


/** A long command and a long result can be opened independently. */
export const commandKey = (id: string) => 'command:' + id

/** Keep the beginning of a script on screen, including the break before its second line. */
export function previewOf(command: string, columns: number) {
  const [first, second, more] = command.split('\n', 3)
  const lines = second === undefined ? first : first + '\n' + second
  const room = columns + (second === undefined ? columns : Math.min(columns, first.length))
  if (lines.length <= room && more === undefined) return lines
  return Array.from(lines).slice(0, room - 1).join('').trimEnd() + '…'
}
