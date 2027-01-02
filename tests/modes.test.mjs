// The types of projects: what each of them opens on, which pages come first, and that everything else
// stays the same when somebody goes from one project to another.
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'
import { home } from './home.mjs'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'

async function load(contents) {
  const options = { bundle: true, format: 'esm', platform: 'node', write: false, jsx: 'automatic' }
  const { outputFiles } = await build({
    ...options,
    stdin: { contents, resolveDir: path.resolve('apps/ui/src'), loader: 'ts' },
    // The pages themselves are not opened here, only who has them.
    external: ['../features/*'],
    loader: { '.txt': 'text', '.css': 'empty' },
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const app = await load(
  "export * from './app/modes.ts'\nexport { agentTabs } from './app/tabs.ts'\nexport { projectModes } from '@fledgent/contracts'",
)
const { modes, modeFor, pageIn, tabsOf, firstTabs, agentTabs, projectModes } = app
const ids = (tabs) => tabs.map(([id]) => id)

test('every type of project has all shared pages once, and its own ones first', () => {
  assert.deepEqual(Object.keys(modes), [...projectModes])
  const shared = new Set(ids(agentTabs))
  for (const [id, mode] of Object.entries(modes)) {
    const tabs = ids(tabsOf(mode))
    assert.equal(mode.id, id)
    assert.equal(new Set(tabs).size, tabs.length, id)
    for (const page of shared) assert.ok(tabs.includes(page), `${id} has no ${page}`)
    // What only this type has is its work area, and these pages are the first ones.
    const own = tabs.filter((page) => !shared.has(page))
    assert.deepEqual(own, mode.work ? [mode.work.one, mode.work.all] : [])
    assert.deepEqual(tabs.slice(0, own.length), own)
    assert.deepEqual(Object.keys(mode.pages ?? {}), own)
    assert.ok(tabs.includes(mode.home))
    for (const [page, other] of [['tasks', 'team']])
      assert.ok(tabs.indexOf(page) < tabs.indexOf(other), id)
  }
  const first = Object.fromEntries(Object.values(modes).map((m) => [m.id, ids(firstTabs(m))]))
  assert.deepEqual(first, {
    generic: ['home', 'running', 'agentTerminals'],
    software: ['home', 'running', 'agentTerminals', 'files'],
    images: ['artboard', 'gallery', 'home', 'running', 'agentTerminals', 'tasks'],
    video: ['screening', 'shots', 'home', 'running', 'agentTerminals', 'tasks'],
    writing: ['draft', 'changes', 'home', 'running', 'agentTerminals', 'tasks'],
  })
  // Software is the generic project with its files at another place, and nothing else.
  const without = (mode) => ids(tabsOf(mode)).filter((page) => page !== 'files')
  assert.deepEqual(without(modes.software), without(modes.generic))
  assert.equal(modes.software.home, modes.generic.home)
})

test('a project without a type, or with an unknown one, is generic', () => {
  for (const a of [undefined, {}, { mode: '' }, { mode: 'music' }, { mode: 'toString' }])
    assert.equal(modeFor(a), modes.generic)
  assert.equal(modeFor({ mode: 'video' }), modes.video)
})

test('a page goes along to the next project, and a page for work becomes the one that is there', () => {
  for (const mode of Object.values(modes)) {
    for (const page of ids(agentTabs)) assert.equal(pageIn(mode, page), page)
    for (const page of ['settings', 'log', 'documents', 'free']) assert.equal(pageIn(mode, page), page)
  }
  assert.equal(pageIn(modes.video, 'artboard'), 'screening')
  assert.equal(pageIn(modes.video, 'gallery'), 'shots')
  assert.equal(pageIn(modes.writing, 'shots'), 'changes')
  assert.equal(pageIn(modes.images, 'gallery'), 'gallery')
  for (const page of ['artboard', 'shots', 'draft']) {
    assert.equal(pageIn(modes.generic, page), 'home')
    assert.equal(pageIn(modes.software, page), 'home')
  }
})

test('the type is kept with the project, and older or later data opens as a generic one', async (t) => {
  const w = await home(t)
  const a = w.init('pictures'),
    b = w.init('old')
  let app = w.start()
  const read = async (id) => (await w.ask({ op: 'list' })).agents.find((x) => x.id === id)
  assert.equal((await read(a)).mode, undefined)
  await w.mode(a, 'images')
  assert.equal((await read(a)).mode, 'images')
  await assert.rejects(w.mode(a, 'music'))
  const about = () =>
    JSON.parse(fs.readFileSync(path.join(w.env.FLEDGENT_HOME, 'projects', a, 'files', 'project.json'), 'utf8'))
  assert.equal(about().mode, 'images')
  // Somebody else starts it, and another version has written a type that this one does not know.
  app.child.stdin.end()
  await new Promise((done) => app.child.once('close', done))
  const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
  const row = db.prepare('SELECT body FROM agents WHERE id=?').get(b)
  db.prepare('UPDATE agents SET body=? WHERE id=?').run(
    JSON.stringify({ ...JSON.parse(row.body), mode: 'music' }),
    b,
  )
  db.close()
  app = w.start()
  assert.equal((await read(a)).mode, 'images')
  assert.equal(modeFor(await read(a)), modes.images)
  assert.equal(modeFor(await read(b)), modes.generic)
  // The generic type is the same as none.
  await w.mode(a, 'generic')
  assert.equal(modeFor(await read(a)), modes.generic)
})
