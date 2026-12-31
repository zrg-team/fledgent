// The sessions of a team member, on its card and in its panel.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `export * from './sessions'`,
    resolveDir: 'apps/ui/src/features/team',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { sessionsOf, fewOf, askLater, stateOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const terminal = (id, state, since, more) => ({
  ...{ id, agent: 'shop', client: 'claude', member: 'lens', since, resume: 'key-' + id },
  ...{ look: state && { state, since, title: 'About ' + id, prompt: null, tasks: [], past: [] } },
  ...more,
})
const stored = (key, used, more) => ({
  ...{ id: 'claude/' + key, key, client: 'claude', agent: 'shop', member: 'lens', used },
  ...{ title: 'About ' + key, prompt: 'Ask ' + key, ...more },
})
const disk = (list, total = list.length) => ({ lens: { total, list } })
const ids = (rows = []) => rows.map((s) => s.id)

test('what needs the user comes first, then what works, and what is over is newest first', () => {
  const ended = { ended: { at: 50, code: 0 } }
  const { lens, rivet } = sessionsOf(
    'shop',
    [
      terminal('ready', 'idle', 30),
      terminal('over', undefined, 10, ended),
      terminal('later', 'working', 90),
      terminal('works', 'working', 20),
      terminal('asks', 'waiting', 80),
      terminal('elsewhere', 'working', 5, { agent: 'other' }),
      terminal('user', 'working', 5, { member: undefined }),
    ],
    [],
    { ...disk([stored('new', 60), stored('old', 40)]), rivet: { total: 1, list: [stored('his', 70)] } },
  )
  // Those that work keep their places, however often they go on.
  assert.deepEqual(ids(lens.list), [
    'asks',
    'works',
    'later',
    'ready',
    'claude/new',
    'over',
    'claude/old',
  ])
  assert.deepEqual(ids(rivet.list), ['claude/his'])
  assert.deepEqual([lens.total, rivet.total], [7, 1])
  assert.deepEqual(lens.list.map(stateOf).slice(0, 4), ['waiting', 'working', 'working', undefined])
})

test('a session is listed once, and one in another window says what it does there', () => {
  const again = { ...terminal('two', 'idle', 30), resume: 'same' }
  const closed = terminal('one', undefined, 10, { resume: 'same', ended: { at: 20, code: 0 } })
  const away = { client: 'claude', key: 'away', state: 'working', since: 99, started: 1 }
  const { lens } = sessionsOf(
    'shop',
    [closed, again],
    [away],
    disk([stored('away', 60, { runs: {} }), stored('open', 50, { runs: {} }), stored('same', 40)], 100),
  )
  assert.equal(lens.total, 100, 'the one with two terminals counts once')
  assert.deepEqual(ids(lens.list), ['claude/away', 'two', 'claude/open'])
  assert.deepEqual(
    lens.list.map((s) => s.mood),
    ['working', 'idle', 'open'],
  )
  assert.equal(lens.list[0].at, 99)
})

test('a short list has something of everything that a member did', () => {
  const done = (id, at, more) =>
    terminal(id, undefined, 1, { ended: { at, code: 0 }, resume: id, ...more })
  const answer = (n) => done('answer' + n, 90 - n, { run: { op: 'teamAsk' }, title: 'Question ' + n })
  const nightly = (n) =>
    stored('night' + n, 50 - n, { title: n % 2 ? 'Nightly check' : 'nightly check ' })
  const { lens } = sessionsOf(
    'shop',
    [...[1, 2, 3, 4, 5].map(answer), terminal('works', 'working', 20)],
    [],
    disk([...[1, 2, 3, 4, 5, 6].map(nightly), stored('invoice', 10)], 300),
  )
  assert.equal(lens.total, 306)
  assert.deepEqual(ids(fewOf(lens.list, 4)), ['works', 'answer1', 'claude/night1', 'claude/invoice'])
  assert.deepEqual(ids(fewOf(lens.list, 2)), ['works', 'answer1'])
})

test('what needs the user is never cut off without a word', () => {
  const asks = [1, 2, 3, 4, 5, 6].map((n) => terminal('ask' + n, 'waiting', n))
  const { lens } = sessionsOf('shop', asks, [], {})
  const few = fewOf(lens.list, 4)
  assert.deepEqual(ids(few), ['ask1', 'ask2', 'ask3', 'ask4'])
  assert.equal(askLater(lens.list, few), 2)
})
