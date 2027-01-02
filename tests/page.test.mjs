import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { build } from 'esbuild'
import { program, remove } from './program.mjs'

async function load(entry) {
  const options = { entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false }
  const { outputFiles } = await build(options)
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fledgent page '))
  t.after(() => remove(dir))
  return dir
}
const page = fs.readFileSync('dist/ui/index.html', 'utf8')
const read = (name) => fs.readFileSync(path.join('dist/ui', name), 'utf8')
const parts = fs.readdirSync('dist/ui/parts')

test('the project groups keep one searchable tab for each page', async () => {
  const { agentTabs, tabGroups, tabOf } = await load('apps/ui/src/app/tabs.ts')
  const ids = (tabs) => tabs.map(([id]) => id)
  const groups = Object.fromEntries(tabGroups.map(({ name, tabs }) => [name, ids(tabs)]))
  assert.deepEqual(groups.projectActivity, ['home', 'running', 'agentTerminals'])
  assert.deepEqual(groups.collaboration, ['tasks', 'team'])
  assert.deepEqual(groups.resources, ['instructions', 'mcp', 'skills', 'results', 'files'])
  assert.deepEqual(groups.enhance, ['memory', 'grown', 'features'])
  assert.deepEqual(groups.projectApps, ['agentApps'])
  assert.deepEqual(groups.tracking, ['productivity', 'costs', 'storage'])
  const order = Object.values(groups).flat()
  assert.equal(new Set(order).size, order.length)
  assert.deepEqual(ids(agentTabs), order)
  for (const id of order) assert.equal(tabOf(id), id)
  for (const id of ['settings', 'log']) assert.equal(tabOf(id), undefined)
  // The page of one feature opens from the list of all, everything else without a tab from the map.
  assert.deepEqual([tabOf('free'), tabOf('documents')], ['features', 'home'])
})

test('the page starts without the parts that are not needed yet', () => {
  const first = [...page.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1])
  assert.ok(first.includes('app.js') && first.length > 1)
  // What is asked for at once is all that the first file needs.
  const asked = [...read('app.js').matchAll(/(?:from|import)"\.\/(parts\/[^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(new Set(first.slice(0, -1)), new Set(asked))
  const code = first.map(read).join('\n')
  assert.ok(code.length < 1.25e6, `The first ${first.length} files have ${code.length} characters`)
  // The terminal, the demo and the texts of each language come when they are needed.
  for (const name of ['TerminalScreen', 'Apps', 'Files', 'Editor', 'Team', 'demo', 'en', 'vi']) {
    assert.ok(
      parts.some((x) => x.startsWith(name + '-')),
      name,
    )
    assert.ok(!first.some((x) => x.startsWith(`parts/${name}-`)), name)
  }
  assert.doesNotMatch(code, /xterm-viewport/)
})

test('lazy pages use only the shared stylesheet', () => {
  assert.deepEqual(parts.filter((name) => name.endsWith('.css')), [])
  assert.match(read('app.css'), /\.prodHero\b/)
})

test('the preview is one file that works by itself', () => {
  const preview = fs.readFileSync('dist/preview.html', 'utf8')
  const outside = preview.slice(0, preview.indexOf('<style>')) + preview.slice(-200)
  assert.doesNotMatch(outside, /<script src|stylesheet|modulepreload/)
  assert.doesNotMatch(preview, /import\("\.\//)
})

test('the web page gets its parts, and nothing else', async (t) => {
  // The hooks run in this order, and the program has to let go of its files first.
  t.after(async () => {
    app.kill()
    await once(app, 'exit')
  })
  const home = folder(t)
  const app = spawn(program, ['ui', '--no-browser'], {
    env: { ...process.env, FLEDGENT_HOME: home, NODE_NO_WARNINGS: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const { origin } = new URL(String(await new Promise((done) => app.stdout.once('data', done))).trim())
  const get = (name) => fetch(origin + name)
  for (const name of ['app.js', ...parts.map((x) => 'parts/' + x)]) {
    const answer = await get('/' + name)
    assert.equal(answer.status, 200, name)
    assert.match(answer.headers.get('content-type'), /^text\/javascript/)
    assert.equal(await answer.text(), read(name))
  }
  for (const name of [
    '/parts/',
    '/parts/gone.js',
    '/parts/..%2fapp.js',
    '/parts/../../cli.mjs',
    '/ui/app.js',
  ])
    assert.equal((await get(name)).status, 404, name)
})

/** lib/calm.ts in a browser with a clock of its own. */
async function slowClock(more = {}) {
  const timers = new Map()
  let now = 1000,
    last = 0
  class KeyframeEffect {
    constructor(frame, iterations) {
      Object.assign(this, { getKeyframes: () => [frame], getTiming: () => ({ iterations }) })
    }
  }
  const later = (run, after) => (timers.set(++last, { run, at: now + after }), last)
  const page = {
    ...{ KeyframeEffect, clearTimeout: (id) => timers.delete(id), window: { setTimeout: later } },
    ...{ performance: { now: () => now }, document: { hidden: false, addEventListener() {} } },
    ...more,
  }
  const options = { entryPoints: ['apps/ui/src/lib/calm.ts'], bundle: true, write: false }
  const { outputFiles } = await build({ ...options, format: 'iife', globalName: 'made' })
  const made = vm.runInNewContext(outputFiles[0].text + ';made', page)
  function pass(ms) {
    const end = now + ms
    for (;;) {
      const [id, next] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] ?? []
      if (!next || next.at > end) break
      timers.delete(id)
      now = next.at
      next.run()
    }
    now = end
  }
  const start = (frame, iterations = Infinity, target) => ({
    effect: Object.assign(new KeyframeEffect(frame, iterations), { target }),
    playState: 'running',
    moved: 0,
    time: 500,
    pause() {
      this.playState = 'paused'
    },
    play() {
      this.playState = 'running'
    },
    get currentTime() {
      return this.time
    },
    set currentTime(to) {
      this.time = to
      this.moved++
    },
  })
  return { ...made, timers, pass, start }
}
test('what moves without an end is moved by one slow clock', async () => {
  const { calm, rest, watch, hush, whenCalm, timers, pass, start } = await slowClock()
  const fades = start({ opacity: 1 }),
    turns = start({ transform: 'none' }),
    ends = start({ opacity: 1 }, 1)
  for (const x of [fades, turns, ends]) calm(x)
  pass(1000)
  assert.ok(fades.moved > 7 && fades.moved < 12, String(fades.moved))
  assert.ok(Math.abs(fades.time - 1500) < 110, String(fades.time))
  // It turns as smoothly as the screen can at first, and an animation with an end always does.
  assert.deepEqual([turns.playState, ends.playState], ['running', 'running'])
  pass(3000)
  assert.deepEqual([turns.playState, ends.playState], ['paused', 'running'])
  assert.ok(turns.moved > 20, String(turns.moved))
  // Their classes were taken off. Setting the time would bring them back.
  fades.playState = turns.playState = 'idle'
  const { moved } = fades
  pass(2000)
  assert.equal(fades.moved, moved)
  assert.equal(timers.size, 0)

  // Where a lot moves, the browser moves it while somebody is here. The figures on every page never wait
  // until it is calm.
  const light = start({ transform: 'none' }),
    figure = start({ transform: 'none' })
  calm(light, 'crowd')
  calm(figure, 'figures')
  pass(1000)
  assert.deepEqual([light.playState, light.moved, figure.playState], ['running', 0, 'paused'])
  // While somebody moves a map, nothing on it does, and what can wait is done when it stands still.
  const at = figure.moved
  let told = 0
  hush(true)
  whenCalm(() => told++)
  pass(1000)
  assert.deepEqual([light.playState, light.moved, figure.moved, told], ['paused', 0, at, 0])
  hush(false)
  assert.deepEqual([light.playState, told], ['running', 1])
  // Nobody has touched the page for a while.
  watch(false)
  assert.equal(light.playState, 'paused')
  light.moved = figure.moved = 0
  const from = figure.time
  pass(4000)
  assert.ok(light.moved > 45 && light.moved < 52, String(light.moved))
  assert.ok(figure.moved > 20 && figure.moved < 36, String(figure.moved))
  assert.ok(Math.abs(figure.time - from - 4000) < 170, String(figure.time - from))
  // The figures rest while somebody works elsewhere, and then go on from where they stopped.
  rest(true)
  const [lit, still, stopped] = [light.moved, figure.moved, figure.time]
  pass(4000)
  assert.ok(light.moved > lit + 45)
  assert.deepEqual([figure.moved, figure.time], [still, stopped])
  light.playState = 'idle'
  pass(1000)
  assert.equal(timers.size, 0)
  rest(false)
  pass(1000)
  assert.ok(figure.time > stopped + 850 && figure.time <= stopped + 1000, String(figure.time - stopped))
})
test('figures that are out of view stand still, and nobody notices it', async () => {
  const watched = new Set()
  let tell
  class IntersectionObserver {
    constructor(look) {
      tell = (target, isIntersecting) => look([{ target, isIntersecting }])
    }
    observe = (el) => watched.add(el)
    unobserve = (el) => watched.delete(el)
  }
  const { calm, hush, rest, timers, pass, start } = await slowClock({ IntersectionObserver })
  /** A part of a figure, and whether it is on a map. */
  const part = (figure, map = false) => ({
    closest: (what) => (what.includes('.avatar') ? figure : what === '.canvas' && map ? {} : null),
  })
  const [near, far, lone] = [{}, {}, part(null)]
  const one = (target) => start({ transform: 'none' }, Infinity, target)
  const [here, there, dot, node] = [part(near), part(far), lone, part({}, true)].map(one)
  const eyes = one(part(far))
  for (const run of [here, there, eyes, dot, node]) calm(run, 'figures')
  // Two parts of one figure are asked for once, and a map lets its nodes rest by itself.
  assert.deepEqual([...watched], [near, far, lone])
  tell(far, false)
  tell(near, true)
  pass(2000)
  assert.deepEqual([there.moved, eyes.moved], [0, 0])
  for (const run of [here, dot, node]) assert.ok(run.moved > 13 && run.moved < 19, String(run.moved))
  // It is where it would be by now before it is drawn, and goes on with the others.
  tell(far, true)
  assert.deepEqual([there.moved, there.time, eyes.time], [1, 2500, 2500])
  pass(1000)
  assert.ok(there.moved > 7 && Math.abs(there.time - here.time) < 1, String(there.time - here.time))
  // Nothing at all has to be done when no figure is seen.
  for (const el of watched) tell(el, false)
  node.playState = 'idle'
  pass(1000)
  assert.equal(timers.size, 0)
  // While a map moves and while the figures rest, one that comes into view waits as well.
  const { time } = here
  hush(true)
  tell(near, true)
  pass(500)
  assert.equal(here.time, time)
  hush(false)
  pass(1000)
  assert.ok(here.time > time + 850 && here.time <= time + 1000, String(here.time - time))
  rest(true)
  const at = there.time
  tell(far, true)
  pass(1000)
  assert.equal(there.time, at)
  rest(false)
  // The page was left. Figures that nobody saw are forgotten too.
  for (const run of [here, there, eyes, dot]) run.playState = 'idle'
  pass(1000)
  assert.deepEqual([watched.size, timers.size], [0, 0])
})

test('a page behind other windows stands still until somebody can see it', async () => {
  const options = { entryPoints: ['apps/ui/src/lib/sight.ts'], bundle: true, write: false }
  const { outputFiles } = await build({ ...options, format: 'iife', globalName: 'made' })
  const page = new EventTarget(),
    root = new EventTarget(),
    document = Object.assign(new EventTarget(), { hidden: false, documentElement: root })
  const world = { document, Event, addEventListener: page.addEventListener.bind(page) }
  const { unseen, untilSeen, watchSight } = vm.runInNewContext(outputFiles[0].text + ';made', world)
  watchSight()
  let told = 0,
    drawn = 0
  document.addEventListener('visibilitychange', () => told++)
  const cover = (detail) => page.dispatchEvent(new CustomEvent('covered', { detail }))
  const draw = () => untilSeen().then(() => drawn++)
  const settle = () => new Promise((done) => setImmediate(done))

  assert.equal(unseen(), false)
  await draw()
  cover(true)
  cover(true)
  assert.deepEqual([unseen(), told], [true, 1])
  void draw()
  await settle()
  assert.equal(drawn, 1)
  cover(false)
  await settle()
  assert.deepEqual([unseen(), told, drawn], [false, 2, 2])
  // The app can not know about a window that lets one see through. The pointer and the keyboard do.
  for (const [who, event] of [
    [root, 'pointerenter'],
    [page, 'focus'],
  ]) {
    cover(true)
    assert.equal(unseen(), true)
    who.dispatchEvent(new Event(event))
    assert.equal(unseen(), false)
  }
  // The browser hides a minimized window by itself.
  document.hidden = true
  assert.equal(unseen(), true)
})
