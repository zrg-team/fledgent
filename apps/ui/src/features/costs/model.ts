import { totals, type Client, type Plan, type PlanWindow, type UsageRow } from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'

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

/** Keep compact project figures consistent with the subscription details. */
export const planIsOld = (at: number | null) => !!at && Date.now() - at > 45 * 60000

export function limitName(w: PlanWindow, t: Translator, fmt: Format) {
  const span =
    w.minutes === null
      ? t('costs.limit')
      : w.minutes === 7 * 24 * 60
        ? t('costs.limitWeek')
        : w.minutes % 1440 === 0
          ? t('costs.limitDays', { count: w.minutes / 1440 })
          : fmt.duration(w.minutes * 60)
  return w.scope ? span + ' · ' + w.scope : span
}

export const remaining = (used: number, t: Translator, fmt: Format) =>
  t('costs.limitLeft', { percent: fmt.percent(Math.max(0, 100 - used) / 100) })

export function creditAmount(credit: NonNullable<Plan['credit']>, n: number, fmt: Format) {
  const { currency } = credit
  return currency === 'USD' ? fmt.usd(n) : [fmt.number(n), currency].filter(Boolean).join(' ')
}

/** The ways to group the table. */
export const groups = {
  model: { label: 'common.model', of: mkey },
  folder: { label: 'costs.folder', of: placeOf },
  client: { label: 'common.client', of: (r: UsageRow) => r.client },
  part: { label: 'costs.usedBy', of: (r: UsageRow) => r.part },
} as const
export type GroupId = keyof typeof groups
