// The numbers and lines on the tool map: what a session of each client starts with, in every combination
// of the two optimizations. That the engine does the same is checked in optimization.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bundle } from './bundle.mjs'

const { clientFacts, createFormat, createTranslator, inUse, map, mcp, serverWay } = await bundle(`
  export { clientFacts } from '@fledgent/contracts'
  export { createFormat, createTranslator } from '@fledgent/i18n'
  export * as map from './features/freehand/counts'
  export * as mcp from './features/mcp/standing'
  export { inUse, serverWay } from './lib/ways'
`)
const { amount, countTools, keptIn, nativeSession, sessionOf, withSwitches } = map
const t = createTranslator('en'),
  fmt = createFormat('en', t),
  clients = ['claude', 'codex', 'opencode']

let nth = 0
const route = (name, more) => ({
  ...{ key: name + nth++, name, origin: 'claude', scope: 'user', transport: 'stdio', enabled: false },
  ...more,
})
const tools = (n) => Array.from({ length: n }, (_, i) => ({ name: 'x' + i, description: '', args: [] }))
const project = (routes, settings, more) => ({
  settings: { onDemand: 'off', freehand: false, ...settings },
  freehand: { ready: true, routes, ...more },
})
const total = (a, c) => amount(fmt, sessionOf(a, c).total)

test('every combination has a number of its own, and they add up for each client', () => {
  const routes = clients.map((origin) => route('own', { origin, used: true, tools: tools(7) }))
  routes.push(route('all', { origin: 'local', enabled: true, tools: tools(5) }))
  for (const c of clients) {
    const { replaced, kept, before, after } = countTools(c)
    assert.deepEqual([before, after], [replaced + kept, kept + 1])
    const of = (onDemand, freehand) => sessionOf(project(routes, { onDemand, freehand }), c)
    assert.equal(of('off', false).total.count, before + 12)
    assert.equal(of('off', true).total.count, after + 12)
    // It gets the two tools that look something up in place of those of the servers.
    assert.equal(of('all', false).total.count, before + 2)
    assert.equal(of('all', true).total.count, after + 2)
    for (const freehand of [false, true]) {
      const now = of('all', freehand)
      assert.deepEqual([now.later.count, now.direct.count, now.looksUp], [12, 0, true])
    }
    assert.deepEqual(
      nativeSession(project(routes, { onDemand: 'all', freehand: true }), c),
      of('off', false),
    )
  }
})

test('a tool that nobody has counted is unknown, and none is zero', () => {
  const none = project([])
  assert.equal(amount(fmt, sessionOf(none, 'claude').direct), '0')
  const one = project([route('a', { used: true })])
  assert.equal(amount(fmt, sessionOf(one, 'claude').direct), '?')
  assert.equal(total(one, 'claude'), countTools('claude').before + '+')
  const both = project([route('a', { used: true }), route('b', { used: true, tools: tools(3) })])
  assert.equal(amount(fmt, sessionOf(both, 'claude').direct), '3+')
  // It has said that it has none.
  assert.equal(
    amount(fmt, sessionOf(project([route('a', { used: true, tools: [] })]), 'claude').direct),
    '0',
  )
})

test('a server counts once, and only for the clients whose sessions get it', () => {
  const shared = { enabled: true, tools: tools(4) }
  const routes = [
    route('docs', { used: true, tools: tools(4) }),
    // The same one in another client, for all of them.
    route('docs', { ...shared, origin: 'codex', used: true, twins: ['claude'] }),
    route('off', { used: false, tools: tools(9) }),
    route('off', { origin: 'local', tools: tools(9) }),
  ]
  const count = (c, onDemand) => {
    const { direct, later } = sessionOf(project(routes, { onDemand }), c)
    return [direct.count, later.count]
  }
  for (const c of clients) assert.deepEqual(count(c, 'off'), [4, 0], c)
  for (const c of clients.slice(1)) assert.deepEqual(count(c, 'all'), [0, 4], c)
})

test('what has rules in its client, or only works on demand, is counted where it is', () => {
  const why = { code: 'x', text: '' }
  const routes = [
    route('ruled', { used: true, native: why, tools: tools(3) }),
    route('bound', { origin: 'local', enabled: true, bound: why, tools: tools(6) }),
  ]
  const off = sessionOf(project(routes), 'claude'),
    on = sessionOf(project(routes, { onDemand: 'all' }), 'claude')
  assert.deepEqual([off.direct.count, off.later.count], [3, 0])
  assert.deepEqual([on.direct.count, on.later.count], [3, 6])
  // A client that does not allow the server of Fledgent keeps loading everything itself.
  const refusing = sessionOf(project(routes, { onDemand: 'all' }, { refusing: ['claude'] }), 'claude')
  assert.deepEqual([refusing.looksUp, refusing.direct.count, refusing.later.count], [false, 3, 0])
})

test('skills are no tools, only the one that reads them is', () => {
  const a = project([])
  assert.deepEqual(sessionOf(a, 'claude'), sessionOf({ ...a, kit: { skills: tools(20) } }, 'claude'))
  for (const c of clients) {
    const { skill } = clientFacts[c].freehand,
      of = (strict) => keptIn(c, strict).flatMap((x) => x.names)
    assert.deepEqual(of(false), [...of(true), ...(skill ? [skill] : [])])
  }
})

test('the browser of a client is on in every mode, until somebody turns it off', () => {
  const part = { native: { code: 'nativePart', text: '' } }
  for (const onDemand of [undefined, 'all', 'off']) {
    const of = (used) => {
      const r = route('node_repl', { origin: 'codex', used, ...part }),
        a = project([r], { onDemand, freehand: true })
      const standing = mcp.standingOf(r, undefined, { a, db: {} })
      return [inUse(r), serverWay(a, r, 'codex'), serverWay(a, r, 'claude'), standing]
    }
    assert.deepEqual(of(true), [true, 'client', undefined, 'own'], onDemand)
    assert.deepEqual(of(false), [false, 'off', undefined, 'off'], onDemand)
  }
  // A project from before does not get the other servers of its clients.
  const other = route('docs', { origin: 'codex' }),
    a = project([other], { onDemand: undefined, freehand: true })
  assert.deepEqual([inUse(other), serverWay(a, other, 'codex')], [false, undefined])
})

test('a project from before these were two features has Bash alone', () => {
  // It does not say which servers of its client would be in a session, and nobody has counted them.
  const routes = [route('own'), route('all', { origin: 'local', enabled: true, tools: tools(5) })]
  const a = project(routes, { onDemand: undefined, freehand: true }),
    now = sessionOf(a, 'claude')
  assert.deepEqual([now.mode, now.looksUp, now.later.count, now.direct.count], ['chosen', false, 5, 0])
  assert.equal(now.total.count, countTools('claude', true).after)
  const { direct, total } = nativeSession(a, 'claude')
  assert.deepEqual([direct, total.count], [{ count: 5, more: true }, countTools('claude').before + 5])
  // One switch never takes the other one along.
  assert.equal(withSwitches(a, true, true), a)
  assert.deepEqual(withSwitches(a, true, false).settings, { onDemand: 'chosen', freehand: false })
  assert.deepEqual(withSwitches(a, false, true).settings, { onDemand: 'off', freehand: true })
  assert.deepEqual(withSwitches(project([]), true, false).settings, { onDemand: 'all', freehand: false })
})
