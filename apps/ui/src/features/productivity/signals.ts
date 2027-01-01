import type { Client, LiveUsual, Scan, View } from '@fledgent/contracts'
import { dayOf, recent } from '../../lib/dates'

type Project = Pick<View, 'name' | 'id' | 'scan' | 'evaluation'>
type Counts = { passes: number; fails: number }
function empty() {
  return { sessions: 0, unknown: 0, limited: 0, clean: 0, mixed: 0, failed: 0 }
}
type Bucket = ReturnType<typeof empty>
function stats(row: Bucket) {
  const checked = row.clean + row.mixed + row.failed
  const eligible = row.sessions - row.unknown - row.limited
  return { ...row, checked, eligible, quiet: eligible - checked }
}

function add(row: Bucket, source: Bucket) {
  row.sessions += source.sessions
  row.unknown += source.unknown
  row.limited += source.limited
  row.clean += source.clean
  row.mixed += source.mixed
  row.failed += source.failed
}

function rollup() {
  const total = empty()
  const dates = new Map<string, Bucket>()
  const commands = new Map<string, Counts>()
  function record(day: string, row: Bucket, trendOnly = false) {
    if (!trendOnly) add(total, row)
    if (!day) return
    let bucket = dates.get(day)
    if (!bucket) {
      bucket = empty()
      dates.set(day, bucket)
    }
    add(bucket, row)
  }
  function check(name: string, counts: Counts) {
    const pair = commands.get(name) ?? { passes: 0, fails: 0 }
    pair.passes += counts.passes
    pair.fails += counts.fails
    if (!commands.has(name)) commands.set(name, pair)
  }
  function finish(days: number, window: string[], daysRestricted: boolean) {
    const previous = empty()
    for (const day of window.slice(0, days)) add(previous, dates.get(day) ?? empty())
    const current = empty()
    const bars = window.slice(days).map((day) => {
      const row = dates.get(day) ?? empty()
      add(current, row)
      return { day, ...stats(row) }
    })
    return {
      ...stats(total),
      active: [...dates.keys()].filter((day) => !daysRestricted || day >= window[days]).length,
      bars,
      current: stats(current),
      previous: stats(previous),
      checks: [...commands]
        .map(([command, c]) => ({ command, ...c }))
        .sort((a, b) => b.fails - a.fails || b.passes - a.passes || a.command.localeCompare(b.command)),
    }
  }
  return { record, check, finish }
}

// Scan dates describe whole sessions. Never infer a client or a day from the capped
// list of example sessions in a legacy check.
export function signals(projects: Project[], days: number) {
  const span = days || 14
  const window = recent(span * 2)
  const included = (day: string) => !days || (day >= window[span] && day <= window[window.length - 1])
  const all = rollup()
  const groups = new Map<Client, ReturnType<typeof rollup>>()
  const tests = []
  let unscanned = 0,
    skipped = 0,
    children = 0
  const missing = new Set<Client>()
  function forClient(client: Client) {
    let group = groups.get(client)
    if (!group) {
      group = rollup()
      groups.set(client, group)
    }
    return group
  }
  for (const { scan, evaluation, name, id } of projects) {
    for (const run of Object.values(evaluation ?? {})) {
      if (!run?.ended || !included(dayOf(run.ended))) continue
      for (const item of run.items) {
        if (
          item.before == null ||
          item.after == null ||
          !['added', 'kept', 'same', 'stopped'].includes(item.state)
        )
          continue
        tests.push({
          id,
          project: name,
          from: run.from,
          client: run.client,
          at: run.ended,
          name: item.label || item.name,
          before: item.before,
          after: item.after,
        })
      }
    }
    if (!scan.at) {
      unscanned++
      continue
    }
    skipped += scan.skipped
    children += scan.children
    for (const c of scan.missing) missing.add(c)
    const undated = days ? undefined : { ...scan.totals }
    // Older dates need no per-client work in a bounded window. Use the
    // scanner's totals only to recover sessions without a recorded date.
    function record(day: string, totals: Scan['totals']) {
      const prior = !included(day)
      if (prior && (day < window[0] || day >= window[span])) return
      for (const key in totals) {
        const client = key as Client
        const sessions = totals[client]
        if (!sessions) continue
        if (day && undated) undated[client] -= sessions
        if (sessions < 0) continue
        const row = {
          sessions,
          unknown: scan.verification ? 0 : sessions,
          clean: 0,
          mixed: 0,
          failed: 0,
          limited: 0,
        }
        all.record(day, row, prior)
        forClient(client).record(day, row, prior)
      }
    }
    for (const day in scan.daily) record(day, scan.daily[day])
    if (undated) record('', undated)
    for (const v of scan.verification ?? []) {
      const prior = !included(v.day)
      if (prior && (v.day < window[0] || v.day >= window[span])) continue
      const group = forClient(v.client)
      const row = {
        sessions: 0,
        unknown: 0,
        clean: v.clean,
        mixed: v.mixed,
        failed: v.failed,
        limited: v.limited,
      }
      group.record(v.day, row, prior)
      all.record(v.day, row, prior)
      if (prior) continue
      for (const command in v.commands) {
        group.check(command, v.commands[command])
        all.check(command, v.commands[command])
      }
    }
    if (!days && !scan.verification) for (const c of scan.candidates) all.check(c.command, c)
  }
  const byClient = [...groups]
    .map(([client, group]) => ({ client, ...group.finish(span, window, !!days) }))
    .filter((row) => row.sessions)
    .sort((a, b) => b.sessions - a.sessions)
  return {
    total: all.finish(span, window, !!days),
    byClient,
    tests,
    unscanned,
    skipped,
    children,
    missing: [...missing],
  }
}

function median(values: number[]) {
  if (!values.length) return undefined
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return (values[mid] + values[values.length - 1 - mid]) / 2
}

// The recent-session endpoint has no timestamps. Its sample must stay separate from the period.
export function effort(sessions: LiveUsual['sessions']) {
  const groups = new Map<Client, LiveUsual['sessions']>()
  for (const session of sessions) {
    if (!session || !session.work.turns) continue
    if (!groups.has(session.client)) groups.set(session.client, [])
    groups.get(session.client)!.push(session)
  }
  return [...groups].map(([client, rows]) => {
    const known = rows.filter((s) => s.work.failed != null)
    const timed = rows.filter((s) => s.work.active > 0)
    return {
      client,
      count: rows.length,
      timed: timed.length,
      active: median(timed.map((s) => s.work.active)),
      turns: median(rows.map((s) => s.work.turns))!,
      known: known.length,
      failures: known.filter((s) => s.work.failed! > 0).length,
    }
  })
}
