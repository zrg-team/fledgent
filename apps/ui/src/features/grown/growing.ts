import { clients, maxOwnRules, type Check, type Client, type Note, type View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { cameFrom } from '../../lib/skills'
import { commandList } from '../map/graph'
import { nameOf, waysOf, type Way, type WayState } from './ways'

const unknown = 0
/**
 * Whatever grows in a project is a skill for its user, however it is kept: a text that a client loads
 * when it needs it, one rule that every session starts with, or the commands to run after a change.
 */
export type Skill = {
  /** The same from the first draft on, so its row stays in its place. */
  key: string
  name: string
  /** The document that it is from. The others are from sessions. */
  file?: string
  /** In how many sessions it was found, and whose they were. */
  sessions: number
  clients: Client[]
  state: WayState
  /** The project has it. */
  has: boolean
  /** Since when, or 0 when nobody has noted it. */
  at: number
  /** Something shows how well it works. */
  proven: boolean
} & (
  | { kind: 'text'; way: Way }
  | { kind: 'rule'; rule: Note; why?: Why }
  | { kind: 'checks'; checks: Check[] }
)

/** Why the project leaves out a rule: it says the opposite of `rule`, or there are too many already. */
export type Why = { rule: string } | 'full'

/** Everything that grows, in the order of the sources. */
export function growingOf(a: View, ways: Way[], t: Translator): Skill[] {
  const since = (kind: string, has: (detail: string) => boolean) =>
    a.events.find((e) => e.kind === kind && has(e.detail))?.at
  const from = (sessions: string[]) => ({
    sessions: new Set(sessions).size,
    clients: clients.filter((c) => cameFrom(sessions, c)),
  })
  const checks = commandList(a),
    commands = checks.map((c) => c.command)
  const full = a.policy.rules.filter((n) => n.auto).length >= maxOwnRules
  /** What the project learns by itself is published without a question, unless something is against it. */
  function waits(note: Note): Skill {
    const alone =
        note.source !== 'import' && a.grow?.[note.source === 'resource' ? 'documents' : 'sessions'],
      rival = a.policy.rules.find((n) => n.id === a.against?.[note.id]),
      why = rival ? { rule: rival.text } : alone && full ? 'full' : undefined
    return { ...rule(note, alone ? (why ? 'same' : 'line') : 'ready'), why } as Skill
  }
  const rule = (note: Note, state: WayState): Skill => ({
    ...{ kind: 'rule', rule: note, key: 'rule-' + note.id, name: note.text, state },
    ...from(note.sessions),
    ...{ file: note.resource, has: state === 'added', proven: false },
    at: note.since ?? since('adopt', (d) => d === note.id) ?? unknown,
  })
  const texts = ways.map(
    (way): Skill => ({
      ...{ kind: 'text', way, key: way.key, name: way.label, file: way.file, state: way.state },
      ...{ sessions: way.count, clients: way.clients, has: !!way.grown },
      proven: way.before !== undefined,
      at: way.grown?.s.proof?.appliedAt ?? unknown,
    }),
  )
  // By name, so that one does not jump when it is published.
  const rules = [...a.pending.map(waits), ...a.policy.rules.map((n) => rule(n, 'added'))].sort((x, y) =>
    x.key.localeCompare(y.key),
  )
  return [
    ...(checks.length
      ? [
          {
            ...{ kind: 'checks', checks, key: 'checks', name: t('overview.checks'), state: 'added' },
            ...from(checks.flatMap((c) => c.sessions)),
            ...{ has: true, proven: true },
            at: since('learn', (d) => d.split(', ').some((x) => commands.includes(x))) ?? unknown,
          } satisfies Skill,
        ]
      : []),
    ...texts.filter((x) => !x.file),
    ...rules.filter((x) => !x.file),
    ...texts.filter((x) => x.file),
    ...rules.filter((x) => x.file),
  ]
}
/** How many skills the project has. Every place that says a number says this one. */
export const grownCount = (a: View, t: Translator) =>
  growingOf(a, waysOf(a, t), t).filter((x) => x.has).length

/** Where a skill is from, in a few words. */
export const originOf = (x: Skill, t: Translator) =>
  x.file
    ? nameOf(x.file)
    : x.sessions || x.kind !== 'rule'
      ? t('common.sessions', { count: x.sessions })
      : t(x.rule.source === 'import' ? 'overview.earlier' : 'overview.noted')
