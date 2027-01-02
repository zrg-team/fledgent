import {
  clients,
  tokenSum,
  type Plan,
  type PlanWindow,
  type Snapshot,
  type Usage,
  type UsageRow,
} from '@fledgent/contracts'
import { recent } from '../lib/dates'

export const sampleModels = ['claude-sonnet', 'gpt-codex', 'local/dev-model']
const factors = [
  5, 8, 7, 4, 9, 3, 6, 10, 4, 8, 4, 11, 9, 6, 8, 5, 6, 10, 3, 7, 4, 8, 5, 9, 11, 6, 13, 4, 9, 7,
]
const hour = 3600000
let checked = Date.now() - 40 * 60000

/** An update in the sample only moves the time forward. */
export const refreshUsage = () => void (checked = Date.now())

/** Sample figures in the shape that engines/meter sends. */
export function usageOf({ agents, rates = [] }: Snapshot): Usage {
  const places = [
    ...agents.filter((a) => a.scan.at).map((a) => ({ agent: a.id })),
    { folder: '~/Projects/website' },
  ]
  const rows = recent(30).flatMap((day, i) =>
    places.flatMap((place, n) =>
      clients.map((client, j): UsageRow => {
        const scale = Math.round((factors[i] + ((i * 3 + j * 7) % 5)) * (4 - n) * Math.max(1, 4 - j))
        const own = n === 0 && i % 6 === 2
        const row = {
          input: scale * 1302,
          output: scale * 275,
          read: scale * 2187,
          write: j === 0 ? scale * 153 : 0,
          long: 0,
        }
        const model = sampleModels[j] ?? client
        const rate = rates.find((r) => r.client === client && r.model === model)
        const priced = rate
          ? (['input', 'output', 'read', 'write'] as const).reduce((n, k) => n + row[k] * rate[k], 0) /
            1e6
          : 0
        return {
          ...row,
          ...place,
          day,
          client,
          model,
          calls: Math.ceil(scale / 8),
          part: own ? (j === 1 ? 'skills' : 'started') : i % 3 === 1 ? 'subagent' : 'session',
          kind: j === 2 ? 'reported' : rate ? 'estimated' : 'unknown',
          usd: j === 2 ? scale * 0.005 : priced,
        }
      }),
    ),
  )
  const spent = (client: string, days: number): PlanWindow['spent'] => {
    const start = recent(days)[0]
    const sum = { input: 0, output: 0, read: 0, write: 0, long: 0 }
    let usd = 0
    for (const r of rows.filter((r) => r.client === client && r.day >= start)) {
      for (const k of ['input', 'output', 'read', 'write'] as const) sum[k] += r[k]
      usd += r.usd
    }
    return tokenSum(sum) ? { tokens: sum, usd, unpriced: 0 } : null
  }
  const limit = (client: string, minutes: number, used: number, left: number, projected: number) => ({
    scope: null,
    minutes,
    used,
    resets: checked + left * hour,
    pace: { projected, runsOut: projected > 100 ? checked + (left / 2) * hour : null },
    spent: spent(client, Math.ceil(minutes / 1440)),
  })
  const plan: Omit<Plan, 'client'> = {
    at: checked,
    name: null,
    windows: [],
    credit: null,
    resetsLeft: null,
    failed: false,
    asks: true,
    tried: checked,
  }
  return {
    at: checked,
    rows,
    plans: [
      {
        ...plan,
        client: 'claude',
        name: 'Max',
        windows: [limit('claude', 300, 38, 2, 63), limit('claude', 10080, 54, 61, 85)],
        credit: { currency: 'USD', used: 3.2, limit: 20, balance: 16.8, unlimited: false },
      },
      {
        ...plan,
        client: 'codex',
        name: 'plus',
        windows: [limit('codex', 10080, 71, 82, 139)],
        resetsLeft: 1,
      },
      { ...plan, client: 'opencode', asks: false },
    ],
    prices: [],
    missing: [],
    skipped: 0,
    unmetered: {},
  }
}
