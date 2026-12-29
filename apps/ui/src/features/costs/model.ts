import { totals, type Client, type PlanWindow, type UsageRow } from '@fledgent/contracts'
import type { Format } from '@fledgent/i18n'

export type Totals = ReturnType<typeof totals>

export type Metric = 'tokens' | 'usd'

export type Row = { key: string; r: UsageRow; sum: Totals }

export const mkey = (x: { client: Client; model: string }) => x.client + '|' + x.model

/** A registered repo, another folder, or neither. */
export const placeOf = (r: UsageRow) =>
  r.agent ? 'agent:' + r.agent : r.folder ? 'folder:' + r.folder : ''

export const money = (fmt: Format, t: Totals) => (t.calls > t.unknown ? fmt.usd(t.amount) : '—')

export function groupBy<T>(rows: T[], key: (s: T) => string) {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const id = key(row)
    if (!map.has(id)) map.set(id, [])
    map.get(id)!.push(row)
  }
  return map
}

/** When a limit stops the work: now if it is full, or never at the current pace. */
const stops = (w?: PlanWindow) =>
  !w || w.used === null ? Infinity : w.used >= 100 ? 0 : (w.pace?.runsOut ?? Infinity)

/** Full limits first, then those that run out soonest, then the most used. */
export const byUrgency = (a?: PlanWindow, b?: PlanWindow) => {
  const [x, y] = [stops(a), stops(b)]
  return x === y ? (b?.used ?? -1) - (a?.used ?? -1) : x - y
}

/** The ways to group the table. */
export const groups = {
  model: { label: 'common.model', of: mkey },
  folder: { label: 'costs.folder', of: placeOf },
  client: { label: 'common.client', of: (r: UsageRow) => r.client },
  part: { label: 'costs.usedBy', of: (r: UsageRow) => r.part },
} as const
export type GroupId = keyof typeof groups
