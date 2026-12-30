// The list of sessions: what needs the user first, then what goes on, then what is over, day by day.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export { inOrder, liveRows } from './features/terminals/list'",
      "export { dayRows, daysOf, doneOf } from './features/terminals/days'",
      "export { wordsOf } from '@fledgent/contracts'",
    ].join('\n'),
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { dayRows, daysOf, doneOf, inOrder, liveRows, wordsOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const minute = 60000,
  day = 86400000
const now = new Date(2026, 5, 17, 15).getTime()
const none = new Set()
const here = (id, state, since, more) => ({
  id,
  client: 'claude',
  agent: 'shop',
  title: 'Session ' + id,
  since: now - 100 * minute,
  look: { state, since: now - since * minute, tasks: [], past: [] },
  ...more,
})
const away = (name, state, more) => ({
  client: 'codex',
  key: name,
  name,
  title: name,
  prompt: null,
  state,
  since: now - minute,
  started: now - 5 * minute,
  dir: null,
  agent: 'shop',
  host: 'terminal',
  app: null,
  ...more,
})
const stored = (id, used, title = 'Stored ' + id) => ({
  id,
  key: id,
  client: 'claude',
  title,
  prompt: 'Asked in ' + id,
  dir: null,
  agent: 'shop',
  folder: null,
  branch: 'main',
  started: null,
  used,
  bytes: 1,
})
const names = new Map([['shop', { name: 'Corner shop' }]])
const live = (more) =>
  liveRows({ ...{ list: [], outside: [], names, closed: none, opened: none, fresh: none }, words: [], tab: 'here', only: 'shop', ...more }) // prettier-ignore
const past = (days, more) =>
  dayRows(days, { closed: none, opened: none, searched: false, whole: true, follows: false, ...more })
/** A list in short words: the parts with their number, and the sessions below them. */
const short = (rows) =>
  rows.map((r) =>
    r.kind === 'group'
      ? `# ${r.group} ${r.count ?? '?'}`
      : r.kind === 'rest'
        ? `+ ${r.count}`
        : r.kind === 'over'
          ? r.key.replace('earlier:', '') + (r.same ? ` x${r.same + 1}` : '')
          : r.key.replace('codex:', ''),
  )

const mixed = [
  here('idle', 'idle', 50),
  here('works', 'working', 1, { since: now - 90 * minute }),
  here('asks', 'waiting', 2),
  here('before', 'working', 9, { since: now - 95 * minute }),
  here('asked', 'waiting', 30),
  here('new', 'idle', 3),
  here('gone', 'idle', 1, { ended: { at: now - minute, code: 0 } }),
]

test('what needs the user comes first, and what works keeps its place', () => {
  assert.deepEqual(short(live({ list: mixed })), [
    ...['# waiting 2', 'asked', 'asks'],
    ...['# working 2', 'before', 'works'],
    ...['# ready 2', 'new', 'idle'],
  ])
})

test('the keys go from session to session in the order of the list', () => {
  const order = inOrder(mixed).map((x) => x.id)
  assert.deepEqual(order, ['asked', 'asks', 'before', 'works', 'new', 'idle', 'gone'])
})

test('sessions in other windows are in a tab of their own, and a search finds them in both', () => {
  const outside = [away('open there', 'idle'), away('busy there', 'working')]
  assert.deepEqual(short(live({ list: mixed, outside })), short(live({ list: mixed })))
  const there = live({ list: mixed, outside, tab: 'outside' })
  assert.equal(short(there).filter((x) => /there$/.test(x)).length, 2)
  assert.equal(short(there)[0], '# working 1')
  assert.equal(there.at(-1).kind, 'bring')
  // One that already has a copy in the app cannot be brought.
  const copied = live({ outside: [outside[0], { ...outside[1], copy: 'x' }], tab: 'outside' })
  assert.ok(!copied.some((r) => r.kind === 'bring'))
  const found = live({ list: [here('there', 'idle', 1)], outside, words: wordsOf('there') })
  assert.deepEqual(short(found).slice(0, 3), ['# ready 1', 'there', '# outside 2'])
})

test('many quiet sessions are behind one line, but never the one on the page', () => {
  const list = Array.from({ length: 12 }, (_, i) => here('s' + i, 'idle', i + 1))
  assert.deepEqual(short(live({ list })), ['# ready 12', 's0', 's1', 's2', 's3', 's4', '+ 7'])
  assert.ok(short(live({ list, current: 's9' })).includes('s9'))
  assert.equal(live({ list, opened: new Set(['rest']) }).filter((r) => r.kind === 'here').length, 12)
  // Among all projects only those with something new are there at once.
  const all = live({ list, only: undefined, fresh: new Set(['s3']) })
  assert.deepEqual(short(all), ['# ready 12', 's3', '+ 11'])
})

test('a closed part says when it holds the session on the page', () => {
  const rows = live({ list: mixed, closed: new Set(['now:ready']), current: 'idle' })
  const part = rows.find((r) => r.group === 'ready')
  assert.deepEqual([part.open, part.holds], [false, true])
  assert.ok(!short(rows).includes('idle'))
})

test('what is over is put into days, and what is older than a month into months', () => {
  const list = [
    stored('noon', now - 3 * 60 * minute),
    stored('night', new Date(2026, 5, 16, 23, 59).getTime()),
    stored('early', new Date(2026, 5, 17, 0, 1).getTime()),
    stored('spring', new Date(2026, 3, 2).getTime()),
    stored('april', new Date(2026, 3, 29).getTime()),
    stored('last year', new Date(2025, 11, 31).getTime()),
  ]
  const days = daysOf(doneOf([], list, [], names), true, now)
  assert.deepEqual(short(past(days)), [
    ...['# day 2', 'noon', 'early', '# day 1', 'night'],
    ...['# month 2', 'april', 'spring', '# month 1', 'last year'],
  ])
  // The end of what was read can be in the middle of a day.
  assert.equal(short(past(days, { whole: false })).at(-2), '# month ?')
})

test('the same request on one day is one line, and opens', () => {
  const list = [
    stored('a', now - minute, 'Fix the search'),
    stored('b', now - 2 * minute, 'fix the search '),
    stored('c', now - 3 * minute, 'Other'),
    stored('d', now - day, 'Fix the search'),
  ]
  const done = doneOf([], list, [], names),
    days = daysOf(done, true, now)
  assert.deepEqual(short(past(days)), ['# day 3', 'a x2', 'c', '# day 1', 'd'])
  assert.deepEqual(short(past(days, { opened: new Set(['same:earlier:a']) })).slice(1, 4), [
    'a x2',
    'b',
    'c',
  ])
  // The one on the page can always be seen, and so can all that a search finds.
  assert.ok(short(past(days, { current: 'earlier:b' })).includes('b'))
  assert.deepEqual(short(past(daysOf(done, false, now))), ['# day 3', 'a', 'b', 'c', '# day 1', 'd'])
})

test('a session without a time does not stop the list', () => {
  const days = daysOf(
    doneOf([], [stored('ok', now), stored('odd', NaN), stored('old', 0)], [], names),
    true,
    now,
  )
  assert.equal(
    days.reduce((sum, d) => sum + d.count, 0),
    3,
  )
})

test('thousands of sessions are put in order in a moment, and stay the same objects', () => {
  const list = Array.from({ length: 5000 }, (_, i) => stored('s' + i, now - i * 20 * minute))
  const first = doneOf([], list, [], names)
  const from = performance.now()
  const rows = past(daysOf(doneOf([], list, [], names), true, now))
  const took = performance.now() - from
  assert.equal(rows.filter((r) => r.kind === 'over').length, 5000)
  assert.ok(took < 150, `it took ${took} ms`)
  // A row is drawn again only when its object is another one.
  const again = doneOf([], list, [], names)
  assert.ok(again.every((d, i) => d === first[i]))
})
