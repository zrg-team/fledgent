import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './app/bitScene'; export { Brand } from './components/Brand'",
    resolveDir: 'apps/ui/src',
  },
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  bundle: true,
  write: false,
})
const { bitScene, idleScene, Brand } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const local = (hour, day = 10, month = 3, year = 2026) => new Date(year, month - 1, day, hour)
const choose = (activity, time = local(23)) =>
  bitScene({ sessions: [], works: [], busy: false, ...activity }, time)
const terminal = (state, act, tasks = []) => ({
  id: 'one',
  client: 'codex',
  resume: 'session',
  since: Date.now() - 60000,
  look: { state, doing: act ? { act } : null, tasks },
})
const work = terminal('working')
const idle = terminal('idle')

test('idle hours use local time, including overnight and at day boundaries', () => {
  const hours = [0, 5, 6, 7, 8, 11, 12, 13, 14, 17, 18, 21, 22, 23]
  assert.deepEqual(
    hours.map((h) => idleScene(local(h))),
    [
      'sleep',
      'sleep',
      'wake',
      'wake',
      'wave',
      'wave',
      'lunch',
      'lunch',
      'idle',
      'idle',
      'evening',
      'evening',
      'sleep',
      'sleep',
    ],
  )
  assert.equal(idleScene(local(15, 14)), 'weekend')
  assert.equal(idleScene(local(15, 1)), 'calendar')
  assert.equal(idleScene(local(15, 30, 4)), 'calendar')
  assert.equal(idleScene(local(15, 14, 2)), 'heart')
  for (const day of [
    local(10, 1, 1),
    local(10, 31, 12),
    local(10, 29, 2, 2028),
    local(10, 13, 9),
    local(10, 12, 9, 2028),
    local(10, 31, 10),
    local(10, 25, 12),
  ]) {
    assert.equal(idleScene(day), 'party')
    assert.equal(choose({ sessions: [work] }, day), 'working')
  }
  assert.notEqual(idleScene(local(10, 13, 9, 2028)), 'party')
  assert.equal(idleScene(local(23, 31, 12)), 'sleep')
})

test('working, questions and visible background tasks outrank the clock', () => {
  const from = (...sessions) => choose({ sessions })
  assert.equal(from(work), 'working')
  assert.equal(from(work, terminal('waiting')), 'waiting')
  assert.equal(from(terminal('waiting'), work), 'waiting')
  assert.equal(from(work, work), 'multitasking')
  assert.equal(from(idle, work), 'working')
  assert.equal(from({ since: Date.now() }), 'launch')
  assert.equal(from({ since: 0 }, idle, { ...work, ended: { code: 0 } }), 'sleep')
  for (const [act, expected] of [
    ['edit', 'working'],
    ['read', 'learning'],
    ['web', 'searching'],
    ['plan', 'thinking'],
    ['agent', 'multitasking'],
  ])
    assert.equal(from(terminal('working', act)), expected)
  for (const kind of ['timer', 'server', 'program'])
    assert.equal(from(terminal('idle', null, [{ kind }])), 'sleep')
  for (const kind of ['command', 'agent', 'workflow'])
    assert.equal(from(terminal('idle', null, [{ kind }])), 'working')
  assert.equal(choose({ busy: true }), 'working')
  assert.equal(choose({ works: [{ phase: 'learning' }] }), 'learning')
  assert.equal(choose({ works: [{ phase: 'testing' }] }), 'testing')
  assert.equal(choose({ works: [{ op: 'costScan' }] }), 'searching')
  assert.equal(choose({ works: [{ op: 'quickLearn' }], sessions: [terminal('waiting')] }), 'waiting')
})

test('outside sessions and live tasks count once, and only recent notices affect Bit', () => {
  const live = { ...work.look, client: 'codex', key: 'session' }
  assert.equal(choose({ sessions: [work], live: [live] }), 'working')
  assert.equal(choose({ live: [{ ...live, terminal: 'one' }] }), 'sleep')
  assert.equal(choose({ live: [live] }), 'working')
  assert.equal(choose({ outside: [{ state: 'waiting' }] }), 'waiting')
  assert.equal(choose({ outside: [{ state: 'working', copy: 'one' }] }), 'sleep')
  const notice = { topic: 'terminal:one' }
  assert.equal(choose({ sessions: [idle], notice }), 'done')
  assert.equal(choose({ sessions: [idle] }), 'sleep')
  assert.equal(choose({ sessions: [{ ...work, ended: { code: 1 } }], notice }), 'error')
  assert.equal(choose({ notice: { failed: 'failed' } }), 'error')
  assert.equal(choose({ notice: { started: true, op: 'scan' } }), 'sleep')
  assert.equal(choose({ notice: { op: 'scan' } }), 'done')
})

test('20 sidebar scenes have motion under no-preference and the shared mark is static', () => {
  const css = readFileSync('apps/ui/src/styles/bit.css', 'utf8')
  const [base, motion] = css.split('@media (prefers-reduced-motion: no-preference)')
  assert.doesNotMatch(base, /animation:/)
  const scenes = new Set([...motion.matchAll(/data-scene='(\w+)'/g)].map((m) => m[1]))
  assert.equal(scenes.size, 20)
  const draw = (scene) => renderToStaticMarkup(createElement(Brand, { scene }))
  assert.doesNotMatch(draw(), /data-scene=/)
  assert.match(draw(), /#D5FF67/)
  for (const scene of scenes) {
    const markup = draw(scene)
    assert.match(markup, /aria-hidden="true"/)
    assert.ok(markup.includes('data-scene="' + scene + '"'))
  }
  for (const [, name] of motion.matchAll(/animation:\s*(\w+)/g))
    assert.ok(motion.includes('@keyframes ' + name), name)
})
