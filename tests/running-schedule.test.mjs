import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['apps/ui/src/features/running/schedule.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
})
const { scheduleOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

// Friday, local time. No dependency on the test machine's time zone.
const at = (hour, minute, second = 0) => +new Date(2027, 0, 1, hour, minute, second)
const timer = { detail: '8,23,38,53 * * * *', since: at(7, 0), until: null }

test('the minute list is a regular quarter hour, including across midnight', () => {
  const { rate, calls, estimated } = scheduleOf(timer, at(23, 52, 59))
  assert.deepEqual(rate, { daily: true, weekdays: false, count: 96, interval: 15 })
  assert.deepEqual(calls, [at(23, 53), at(24, 8), at(24, 23), at(24, 38)])
  assert.equal(estimated, true)
  assert.equal(scheduleOf(timer, calls[0]).calls[0], calls[1])
})

test('the first time reported by the client takes precedence, then the rule applies until expiry', () => {
  const first = at(7, 14, 43)
  const schedule = { first, recurring: true, cron: timer.detail, expires: at(7, 38) }
  const task = { ...timer, detail: 'Quarter-hourly', schedule }
  const start = scheduleOf(task, at(7, 0))
  assert.equal(start.estimated, false)
  assert.deepEqual(start.calls, [first, at(7, 23)])
  assert.deepEqual(scheduleOf(task, first).calls, [at(7, 23)])
  assert.deepEqual(scheduleOf(task, at(7, 24)).calls, [])
})

test('weekday and irregular schedules do not claim a uniform daily interval', () => {
  const check = (detail) => scheduleOf({ ...timer, detail }, at(18, 0))
  const work = check('0 9,17 * * 1-5')
  assert.equal(work.calls[0], at(72 + 9, 0))
  assert.deepEqual(work.rate, { daily: false, weekdays: true, count: 2, interval: null })
  assert.equal(check('*/17 * * * *').rate.interval, null)
  assert.equal(check('0 */3 * * *').rate.interval, 180)
  assert.equal(check('0 12 1 * *').rate.daily, false)
  assert.equal(check('0 12 * * *').rate.count, 1)
  assert.equal(check('* * * * *').rate.count, 1440)
})

test('one-time reminders never repeat, even with a cron rule or after the due time', () => {
  const until = at(7, 8)
  const reminder = { ...timer, detail: null, until }
  assert.deepEqual(scheduleOf(reminder, at(7, 1)).calls, [until])
  assert.deepEqual(scheduleOf(reminder, until).calls, [])
  for (const first of [null, until]) {
    const task = { ...timer, schedule: { first, recurring: false, cron: timer.detail } }
    const result = scheduleOf(task, at(7, 1))
    assert.deepEqual(result.calls, [until])
    assert.equal(result.once, true)
    assert.equal(result.rate, undefined)
    assert.deepEqual(scheduleOf(task, until).calls, [])
  }
})

test('missing or unreadable timing data does not create a prediction', () => {
  for (const detail of [null, 'Every morning', '99 9 * * *', '0 9 31 2 *']) {
    const result = scheduleOf({ ...timer, detail }, at(8, 0))
    assert.deepEqual(result.calls, [])
    assert.equal(result.rate, undefined)
  }
})
