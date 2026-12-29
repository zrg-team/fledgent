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

test('the page starts without the parts that are not needed yet', () => {
  const first = [...page.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1])
  assert.ok(first.includes('app.js') && first.length > 1)
  // What is asked for at once is all that the first file needs.
  const asked = [...read('app.js').matchAll(/(?:from|import)"\.\/(parts\/[^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(new Set(first.slice(0, -1)), new Set(asked))
  const code = first.map(read).join('\n')
  assert.ok(code.length < 1.25e6, `The first ${first.length} files have ${code.length} characters`)
  // The terminal, the demo and the texts of each language come when they are needed.
  for (const name of ['TerminalScreen', 'Apps', 'demo', 'en', 'vi']) {
    assert.ok(
      parts.some((x) => x.startsWith(name + '-')),
      name,
    )
    assert.ok(!first.some((x) => x.startsWith(`parts/${name}-`)), name)
  }
  assert.doesNotMatch(code, /xterm-viewport/)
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

test('what moves without an end is moved by one slow clock', async () => {
  // A browser with a clock of its own.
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
  }
  const options = { entryPoints: ['apps/ui/src/lib/calm.ts'], bundle: true, write: false }
  const { outputFiles } = await build({ ...options, format: 'iife', globalName: 'made' })
  const { calm } = vm.runInNewContext(outputFiles[0].text + ';made', page)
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
  const start = (frame, iterations = Infinity) => ({
    effect: new KeyframeEffect(frame, iterations),
    playState: 'running',
    moved: 0,
    time: 500,
    pause() {
      this.playState = 'paused'
    },
    get currentTime() {
      return this.time
    },
    set currentTime(to) {
      this.time = to
      this.moved++
    },
  })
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
})
