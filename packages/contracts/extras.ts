import { z } from 'zod'
import type { Client } from './index'
const client = z.enum(['claude', 'codex', 'opencode'])
const safe = z
  .string()
  .trim()
  .min(1)
  .max(1024)
  .regex(/^[^\x00-\x1f]+$/)
const env = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,127}$/)
const base = {
  name: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_-]{0,47}$/)
    // Freehand had these names before. Their calls in old logs count as Freehand calls. Its name
    // of today is refused on saving, so that a server that already has it can still be read.
    .refine((x) => x !== 'fledgent_freehand' && x !== 'repoagent_freehand'),
  description: z
    .string()
    .trim()
    .max(160)
    .regex(/^[^\x00-\x1f]*$/)
    .default(''),
}
export const LocalSpec = z.discriminatedUnion('transport', [
  z
    .object({
      ...base,
      transport: z.literal('stdio'),
      command: safe,
      args: z.array(safe).max(96).default([]),
      env: z.array(env).max(48).default([]),
    })
    .strict(),
  z
    .object({
      ...base,
      transport: z.literal('http'),
      url: safe.refine((v) => {
        try {
          const u = new URL(v)
          return (
            !u.username &&
            !u.password &&
            !u.search &&
            !u.hash &&
            !/[{}]/.test(v) &&
            (u.protocol === 'https:' ||
              (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)))
          )
        } catch {
          return false
        }
      }),
      bearer: env.optional(),
    })
    .strict(),
])
export type LocalSpec = z.infer<typeof LocalSpec>
export const Passcode = z
  .string()
  .min(10)
  .max(256)
  .refine((v) => v.trim().length >= 10 && !/[\r\n\0]/.test(v))
export const Protection = z
  .object({
    consent: z.literal(true),
    passphrase: Passcode.optional(),
    variable: env,
    secret: z
      .string()
      .min(1)
      .max(16384)
      .regex(/^[^\x00\r\n]+$/),
  })
  .strict()
export type Protection = z.infer<typeof Protection>
export { builtins, type Builtin, type ToolGroup } from './builtins'
export { presets, presetOf, presetSpec, type Preset, type PresetId } from './presets'
const count = z.number().int().nonnegative()
const money = z.number().finite().nonnegative()
/** Usage of one model on one day. engines/meter counts and prices it. */
const meter = z.object({
  input: count,
  output: count,
  read: count,
  /** Every cache write. `long` is the part that is kept for an hour or longer. */
  write: count,
  long: count.default(0),
  model: z.string().max(160),
  day: z.string().max(10),
  client,
  calls: count,
  /** Skills: Fledgent asked the model itself. Started: a session opened through Fledgent. */
  part: z.enum(['session', 'subagent', 'started', 'skills']).default('session'),
  /** Reported by the client, estimated from a price, or unknown and then 0. */
  kind: z.enum(['reported', 'estimated', 'unknown']).default('unknown'),
  usd: money.default(0),
})
export type Meter = z.infer<typeof meter>
export const Report = z.object({
  at: count,
  rows: z.array(meter),
  unavailable: z.boolean().optional(),
  skipped: count,
  missing: z.array(client),
  unmetered: count,
})
export type Report = z.infer<typeof Report>
export const Price = z
  .object({
    client,
    model: z.string().min(1).max(160),
    input: money.max(1000000),
    output: money.max(1000000),
    read: money.max(1000000),
    write: money.max(1000000),
  })
  .strict()
export type Price = z.infer<typeof Price>
/** A limit of a plan that starts again after some time. */
export type PlanWindow = {
  /** The model or feature it is for. Absent when it covers everything. */
  scope: string | null
  minutes: number | null
  /** Percent used. Absent when the limit started again after the last check. */
  used: number | null
  resets: number | null
  /** Where the use so far leads at the same speed. */
  pace: { projected: number; runsOut: number | null } | null
  /** What this machine used since the window started. */
  spent: { tokens: Tokens; usd: number; unpriced: number } | null
}
export type Plan = {
  client: Client
  /** When the client last knew these figures. */
  at: number | null
  name: string | null
  windows: PlanWindow[]
  credit: {
    currency: string | null
    used: number | null
    limit: number | null
    balance: number | null
    unlimited: boolean
  } | null
  resetsLeft: number | null
  /** The client did not answer when it was last asked. */
  failed: boolean
  /** The client is here and can be asked for its limits. */
  asks: boolean
  /** When it was last asked, whether it answered or not. */
  tried: number | null
}
type Tokens = Pick<Meter, 'input' | 'output' | 'read' | 'write' | 'long'>
/** A row for a registered repo, or for another folder on this machine. */
export type UsageRow = Meter & { agent?: string; folder?: string }
/** Everything the Costs screen shows, calculated by engines/meter. */
export type Usage = {
  /** Absent until the first scan. */
  at: number | null
  rows: UsageRow[]
  plans: Plan[]
  /** Reference prices of the models in `rows`. */
  prices: Price[]
  missing: Client[]
  skipped: number
  /** Sessions without usage data, by agent id. The empty id is the whole machine. */
  unmetered: Record<string, number>
}
export const tokenSum = (r: Tokens) => r.input + r.output + r.read + r.write
/** Adds rows up. Every amount in them is already final. */
export function totals(rows: Meter[]) {
  const sum = {
    input: 0,
    output: 0,
    read: 0,
    write: 0,
    tokens: 0,
    calls: 0,
    reported: 0,
    reportedCalls: 0,
    estimated: 0,
    estimatedCalls: 0,
    unknown: 0,
    missingTokens: 0,
    amount: 0,
  }
  for (const r of rows) {
    for (const k of ['input', 'output', 'read', 'write', 'calls'] as const) sum[k] += r[k]
    sum.tokens += tokenSum(r)
    sum.amount += r.usd
    if (r.kind === 'unknown') {
      sum.unknown += r.calls
      sum.missingTokens += tokenSum(r)
    } else {
      sum[r.kind] += r.usd
      sum[`${r.kind}Calls`] += r.calls
    }
  }
  return sum
}
