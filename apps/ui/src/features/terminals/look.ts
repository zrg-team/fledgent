import { clientFacts, type Client, type StepRow } from '@fledgent/contracts'

/** The first line of a step: its sign, the name of the tool, and what it was given. */
export function headOf(client: Client, step: StepRow) {
  const { signs, head } = clientFacts[client].look
  // A label is often the purpose of a command. The client shows the command.
  const given = step.act === 'run' ? (step.detail ?? step.label) : step.label
  return { sign: signs.step, given, ...head(step, given) }
}
const quiet: StepRow['act'][] = ['read', 'search', 'mcp', 'plan', 'wait']
/** It only looks something up, and its client sums that up when it comes several times in a row. */
export const isQuiet = (client: Client, { act }: StepRow) =>
  !!clientFacts[client].look.sums && quiet.includes(act)

/** A long command and a long result can be opened independently. */
export const commandKey = (id: string) => 'command:' + id

/** Keep the beginning of a script on screen, including the break before its second line. */
export function previewOf(command: string, columns: number) {
  const [first, second, more] = command.split('\n', 3)
  const lines = second === undefined ? first : first + '\n' + second
  const room = columns + (second === undefined ? columns : Math.min(columns, first.length))
  if (lines.length <= room && more === undefined) return lines
  return (
    Array.from(lines)
      .slice(0, room - 1)
      .join('')
      .trimEnd() + '…'
  )
}
