import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

async function load(name) {
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/tasks/' + name],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}

const { blank, initialColumns, runOf, external } = await load('model.ts')
const {
  openSessions,
  linkedSessions,
  finishList,
  confirmedSessions,
  resting,
  lastTasks,
  reviewIndex,
  sessionSteps,
  questionIndex,
  transitions,
  resumedRuns,
  reopenTask,
} = await load('taskSessions.ts')
const look = (state, tasks = []) => ({ state, tasks, past: [], since: 10, doing: null })
const here = {
  agent: 'shop',
  client: 'codex',
  id: 'run-1',
  resume: 'session-1',
  title: 'Fix checkout',
  since: 1,
  look: look('idle'),
}
const away = {
  agent: 'shop',
  client: 'claude',
  key: 'session-2',
  title: 'Review checkout',
  dir: '/projects/shop',
  host: 'terminal',
  state: 'idle',
  started: 5,
  since: 10,
}
const task = { ...blank('t-001.md', 'in-progress'), title: here.title, runs: [runOf(here)] }

test('only open project sessions count, including the original when a copy runs here', () => {
  const open = openSessions(
    'shop',
    [
      here,
      { ...here, id: 'other', agent: 'blog', resume: 'other' },
      { ...here, id: 'old', resume: 'old', ended: { at: 2, code: 0 } },
      { ...here, id: 'own', resume: undefined, run: { id: 'own', op: 'teamAsk' } },
    ],
    [
      away,
      { ...away, key: 'other', agent: 'blog' },
      { ...away, key: 'copied', host: 'app', copy: here.id },
    ],
  )
  assert.equal(open.length, 3)
  assert.ok(!resting(open.find((s) => s.key === 'copied')))
  assert.equal(linkedSessions(task, open)[0].terminal.id, here.id)
  assert.equal(linkedSessions({ ...task, runs: [external(away)] }, open)[0].outside.key, away.key)
})

test('links follow a resume once, respect the client, and match by run before the key arrives', () => {
  const resumed = { ...here, id: 'run-2', since: 20 }
  const open = openSessions(
    'shop',
    [
      { ...here, ended: { at: 15, code: 0 } },
      resumed,
      { ...resumed, id: 'run-3', client: 'claude' },
      { ...here, id: 'run-4', resume: undefined },
      { ...here, id: 'run-5', resume: undefined },
    ],
    [],
  )
  const repeated = { ...task, runs: [...task.runs, runOf({ ...here, id: 'run-0' })] }
  assert.deepEqual(
    linkedSessions(repeated, open).map((s) => s.id),
    ['run-2'],
  )
  const pending = { ...task, runs: [runOf({ ...here, id: 'run-4', resume: undefined })] }
  assert.deepEqual(
    linkedSessions(pending, open).map((s) => s.id),
    ['run-4'],
  )
})

test('only idle app terminals without active background work are ready for review', () => {
  const ready = (look) => resting(openSessions('shop', [{ ...here, look }], [])[0])
  assert.ok(ready(look('idle')))
  assert.ok(ready(look('idle', [{ id: 'mcp', kind: 'server', parent: null }])))
  for (const kind of ['agent', 'command', 'monitor', 'workflow'])
    assert.ok(!ready(look('idle', [{ id: 'child', kind, parent: null }])), kind)
  for (const state of ['working', 'waiting', 'unknown']) assert.ok(!ready(look(state)), state)
  assert.ok(!ready(undefined))
  assert.ok(!resting(openSessions('shop', [], [away])[0]))
})

test('completion lists each open session once and only stops the work the user saw', () => {
  const working = { ...here, look: look('working') }
  const next = { ...here, id: 'run-2' }
  const list = (items, live = []) => finishList(task, openSessions('shop', items, []), live)
  const idle = list([here])
  const busy = list([working])
  const waiting = list([working], [{ client: here.client, terminal: here.id, asks: { id: 'ask' } }])
  assert.equal(waiting[0].mood, 'waiting')
  assert.equal(list([{ ...here, look: look('idle', [{ kind: 'command' }]) }])[0].mood, 'working')
  assert.deepEqual(list([{ ...here, ended: { code: 0 } }]), [])
  assert.ok(confirmedSessions(idle, busy))
  assert.ok(confirmedSessions(busy, busy))
  assert.ok(!confirmedSessions(busy, idle))
  assert.ok(!confirmedSessions(waiting, busy))
  assert.ok(!confirmedSessions(list([working, next]), busy))
  assert.ok(!confirmedSessions(list([next]), idle))
})

test('completion distinguishes closable terminals from other apps and history-only reports', () => {
  const link = external(away)
  const linked = { ...task, runs: [link, link, ...task.runs] }
  const history = [{ ...link, stored: { runs: {} } }]
  const live = [{ client: away.client, key: away.key, closes: true }]
  const list = (outside) => finishList(linked, openSessions('shop', [here], outside), live, history)
  const both = list([away])
  assert.equal(both.length, 2)
  assert.ok(confirmedSessions(both, both))
  assert.ok(!confirmedSessions(list([{ ...away, started: away.started + 10 }]), both))
  assert.ok(!list([{ ...away, host: 'app' }])[1].canClose)
  assert.ok(!list([])[1].canClose)
  assert.ok(!confirmedSessions(list([]), both))
})

test('ending the last linked session offers unfinished tasks only, even with earlier runs', () => {
  const columns = [...initialColumns, { id: 'shipped', stage: 'done', title: 'Shipped' }]
  const history = runOf({ ...here, id: 'old', resume: 'old' })
  const shared = { ...task, name: 't-002.md', runs: [history, ...task.runs] }
  const reviewing = { ...task, name: 't-003.md', runs: [...task.runs, external(away)] }
  const shipped = { ...task, name: 't-004.md', state: 'shipped' }
  const unrelated = { ...task, name: 't-005.md', runs: [history] }
  const tasks = [task, shared, reviewing, shipped, unrelated]
  const ended = [runOf({ ...here, id: 'resumed' })]
  assert.deepEqual(lastTasks(tasks, columns, ended, openSessions('shop', [], [away])), [task, shared])
  assert.deepEqual(lastTasks(tasks, columns, ended, openSessions('shop', [here], [])), [])
  assert.deepEqual(lastTasks(tasks, columns, [...ended, external(away)], []), [task, shared, reviewing])
})

test('Review follows resumed sessions and waits for every active run to rest', () => {
  const resumed = { ...here, id: 'resume' }
  const next = { ...here, id: 'other', resume: 'second' }
  const both = { ...task, runs: [runOf(next), ...task.runs] }
  const first = (list, links = both) => reviewIndex(openSessions('shop', list, []))(links)
  assert.equal(first([]), undefined)
  assert.equal(first([resumed]), task.runs[0])
  assert.equal(first([resumed, next]), both.runs[0])
  for (const state of ['working', 'waiting', 'unknown']) {
    const active = { ...next, look: look(state) }
    assert.equal(first([resumed, active]), undefined)
    assert.equal(first([resumed, active], task), task.runs[0])
    assert.equal(first([resumed, { ...active, resume: here.resume }], task), undefined)
  }
  const linkedAway = { ...task, runs: [...task.runs, external(away)] }
  assert.equal(reviewIndex(openSessions('shop', [here], [away]))(linkedAway), undefined)
})

test('a new terminal with a late session key prompts once, without prompting on startup', () => {
  const snapshot = (list, outside = []) => ({ list, ready: true, outside, seen: true })
  const first = { ...snapshot([]), ready: false, seen: false }
  const unknown = { ...here, resume: undefined }
  const initial = new Set([unknown.id])
  assert.deepEqual(transitions(first, snapshot([here], [away])), [])
  assert.deepEqual(transitions(snapshot([unknown]), snapshot([here]), initial), [])
  const later = { ...here, id: 'run-2' }
  const pending = snapshot([{ ...later, resume: undefined }])
  assert.deepEqual(transitions(snapshot([]), pending, initial), [])
  const next = snapshot([later])
  const events = transitions(pending, next, initial)
  assert.equal(events.length, 1)
  assert.ok(events[0].resumed)
  assert.deepEqual(transitions(next, next, initial), [])
  assert.deepEqual(resumedRuns(task, events, []), [])
  assert.deepEqual(resumedRuns(task, events, openSessions('shop', [later], [])), events)
  assert.deepEqual(resumedRuns(task, [{ ...events[0], client: 'claude' }]), [])
  const reopened = reopenTask(task, 'review', events)
  assert.deepEqual(
    reopened.runs.map((x) => x.id),
    [later.id, here.id],
  )
  assert.deepEqual(reopened.runs[0], runOf(later))
  assert.equal(reopened.state, 'review')
  assert.deepEqual(transitions(next, snapshot([{ ...later, ended: { lost: true } }])), [])
  assert.deepEqual(transitions(next, snapshot([{ ...later, ended: { code: 1 } }])), [])
})

test('a returning external conversation reuses its link and a copied session stays separate', () => {
  const old = { list: [], ready: true, outside: [], seen: true }
  const externalTask = { ...task, runs: [external(away)] }
  const events = transitions(old, { ...old, outside: [away] })
  assert.equal(resumedRuns(externalTask, events).length, 1)
  assert.deepEqual(reopenTask(externalTask, 'review', events).runs, externalTask.runs)
  assert.deepEqual(
    transitions(old, {
      ...old,
      list: [{ ...here, copyOf: away.key }],
      outside: [{ ...away, copy: here.id }],
    }),
    [],
  )
})

test('questions follow the right session, including typed requests without a waiting signal', () => {
  const resumed = { ...here, id: 'new' }
  const sessions = openSessions('shop', [resumed], [{ ...away, state: 'waiting' }])
  const form = { client: here.client, terminal: resumed.id, key: here.resume, asks: { id: 'one' } }
  const waiting = questionIndex(sessions, [form])
  const linked = { ...task, runs: [...task.runs, ...task.runs, external(away)] }
  assert.deepEqual(
    waiting(linked).map(({ source }) => source.id),
    [resumed.id, external(away).id],
  )
  assert.equal(waiting(task)[0].session, form)
  assert.deepEqual(questionIndex(sessions, [])(task), [])
  assert.deepEqual(questionIndex([], [form])(task), [])
  assert.deepEqual(questionIndex(sessions, [{ ...form, client: 'claude' }])(task), [])
})

test('a checklist follows session keys and terminal links, keeping duplicate step names distinct', () => {
  const checks = [undefined, 'codex:session-1', 'codex:run:run-1', 'claude:session-1'].map(
    (session) => ({
      text: 'Check',
      ok: false,
      session,
    }),
  )
  const linked = { ...task, checks }
  assert.deepEqual(
    sessionSteps(linked, { ...task.runs[0], id: 'run-2' }).map((s) => s.index),
    [0, 1, 2],
  )
  assert.deepEqual(
    sessionSteps(linked, external(away)).map((s) => s.index),
    [0],
  )
})
