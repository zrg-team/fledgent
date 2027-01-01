import type { LiveTask } from '@fledgent/contracts'
import { Cron, CronPattern } from 'croner'

type Timer = Pick<LiveTask, 'detail' | 'until' | 'schedule' | 'since'>

function frequency(pattern: CronPattern) {
  const { minute, hour, day, month, dayOfWeek } = pattern
  const days = day.every(Boolean) && month.every(Boolean)
  const daily = days && dayOfWeek.every(Boolean)
  const weekdays = days && dayOfWeek.every((on, i) => !!on === (i > 0 && i < 6))
  const minutes = minute.flatMap((on, m) => (on ? [m] : []))
  const hours = hour.flatMap((on, h) => (on ? [h] : []))
  const count = hours.length * minutes.length
  // Check every slot including the gap across midnight. A list such as 8,23,38,53
  // is regular, while a step such as */17 leaves a shorter gap at the hour.
  const gap = 1440 / count
  const regular =
    daily &&
    count > 1 &&
    hours.every((h, i) =>
      minutes.every(
        (m, j) => h * 60 + m === hours[0] * 60 + minutes[0] + (i * minutes.length + j) * gap,
      ),
    )
  return { daily, weekdays, count, interval: regular ? gap : null }
}

/** Read only. Never register a job or run a client from the map. */
export function scheduleOf(task: Timer, now: number) {
  const { schedule, until, detail, since } = task
  const once = schedule ? !schedule.recurring : until != null
  const first = schedule?.first ?? until
  const expires = schedule?.expires
  const calls: number[] = []
  if (first && first > now) calls.push(first)
  const rule = (schedule?.cron ?? detail)?.trim()
  let rate: ReturnType<typeof frequency> | undefined
  if (rule && rule.split(/\s+/).length === 5 && !(once && first)) {
    try {
      const mode = '5-part'
      const cron = new Cron(rule, { mode })
      const start = once ? since : (calls[0] ?? now)
      const next = cron.nextRuns(once ? 1 : 4 - calls.length, new Date(start))
      for (const date of next) if (+date > now) calls.push(+date)
      if (!once && next.length) rate = frequency(new CronPattern(rule, undefined, { mode }))
    } catch {
      // Older clients may send a description without a machine-readable rule.
    }
  }
  return {
    once,
    rate,
    calls: calls.filter((at) => !expires || at < expires),
    estimated: !calls.length || calls[0] !== first,
  }
}
