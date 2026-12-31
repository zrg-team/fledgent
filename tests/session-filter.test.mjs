// What the list of sessions can be narrowed to: project, member, client, status and time.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './features/terminals/filter'",
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { against, boundsOf, factsAway, factsHere, factsStored, fitting, isNarrow, widened } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const day = 86400000,
  now = Date.now()
const stored = (more) => factsStored({ agent: 'shop', client: 'codex', used: now, ...more })
const here = (state, more) =>
  factsHere({
    ...{ id: 'x', agent: 'shop', client: 'claude', since: now - 9 * day },
    look: { state, since: now - 5 * day, tasks: [], past: [] },
    ...more,
  })

test('a session has to fit all that was chosen', () => {
  const f = { project: 'shop', member: 'rivet', client: 'codex', state: 'finished', span: 'today' }
  assert.deepEqual(against(f, stored({ member: 'rivet' })), [])
  assert.deepEqual(against(f, stored({ agent: 'blog', client: 'claude', used: now - 3 * day })), [
    ...['project', 'member', 'client', 'span'],
  ])
  assert.ok(fitting({})(stored()))
  assert.ok(!isNarrow({}) && !isNarrow({ client: undefined }) && isNarrow({ client: 'codex' }))
})

test('sessions of nobody in the team are those of Main', () => {
  const main = fitting({ member: 'main' })
  assert.ok(main(stored()) && main(here('idle')))
  assert.ok(!main(stored({ member: 'rivet' })) && !main(here('idle', { member: 'rivet' })))
  // A session in another window does not know its member. What is on the disk decides that.
  assert.ok(fitting({ member: 'rivet' })(factsAway({ client: 'codex', state: 'idle', since: now })))
})

test('what waits or works is active now, and what is ready or over was when it stopped', () => {
  const today = fitting({ span: 'today' }),
    week = fitting({ span: 'week' })
  assert.ok(today(here('working')) && today(here('waiting')))
  assert.ok(!today(here('idle')) && week(here('idle')))
  assert.ok(!today(here('idle', { ended: { at: now - 2 * day, code: 0 } })))
  assert.equal(here('idle', { ended: { at: now, code: 0 } }).state, 'finished')
  assert.ok(!fitting({ span: 'older' })(here('working')))
})

test('a span begins with a whole day, and what is older follows without a gap', () => {
  const noon = new Date(2026, 2, 31, 12).getTime()
  assert.deepEqual(boundsOf('today', noon), { after: new Date(2026, 2, 31).getTime() })
  assert.deepEqual(boundsOf('week', noon), { after: new Date(2026, 2, 25).getTime() })
  assert.equal(boundsOf('month', noon).after, boundsOf('older', noon).before)
  assert.deepEqual(boundsOf(undefined), {})
})

test('another project has other members', () => {
  assert.deepEqual(widened({ project: 'shop', member: 'rivet', client: 'codex' }, ['project']), {
    client: 'codex',
  })
})
