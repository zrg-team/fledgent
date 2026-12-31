// What does a page cost while nobody touches it? The real app with 100 made-up projects, in Chrome.
// 100 ms/s is a tenth of one processor core. The limits are in docs/PERFORMANCE.md.
//
//   npm run eval pages
//   npm run eval pages -- --projects 12 --page Memory --at 2026-12-31T10:00
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { appIn, built, home } from '../home.mjs'

const { values } = parseArgs({
  options: {
    projects: { type: 'string', default: '100' },
    page: { type: 'string' },
    seconds: { type: 'string', default: '3' },
    /** What the mascots do depends on the time. In the evening they move most. */
    at: { type: 'string', default: '2026-11-11T19:00' },
    app: { type: 'string', default: built('app') },
  },
})
const chrome = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((file) => file && fs.existsSync(file))
if (!chrome) throw new Error('Set CHROME to the program of Chrome')

/** Runs in the page before anything else: its clock starts at `at`. */
const clock = (at) => `{
  const Real = Date, ahead = new Real(${JSON.stringify(at)}) - Real.now()
  globalThis.Date = class extends Real {
    constructor(...given) { given.length ? super(...given) : super(Real.now() + ahead) }
    static now() { return Real.now() + ahead }
  }
}`

/** Reads what a program says until something in it fits. */
const wait = (stream, pattern) =>
  new Promise((done, fail) => {
    let said = ''
    stream.on('data', (data) => {
      said += data
      const found = pattern.exec(said)
      if (found) done(found[1])
    })
    stream.on('end', () => fail(new Error('It has ended: ' + said.slice(-300))))
  })
/** Asks a tab of Chrome. */
async function tab(address) {
  const tabs = await (await fetch(`http://${new URL(address).host}/json`)).json()
  const socket = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((done) => (socket.onopen = done))
  const open = new Map()
  let n = 0
  socket.onmessage = ({ data }) => {
    const { id, result } = JSON.parse(data)
    open.get(id)?.(result)
  }
  const send = (method, params = {}) =>
    new Promise((done) => {
      open.set(++n, done)
      socket.send(JSON.stringify({ id: n, method, params }))
    })
  const run = async (expression) => {
    const said = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (said.exceptionDetails) throw new Error(said.exceptionDetails.exception?.description)
    return said.result.value
  }
  return { send, run }
}

const h = home()
const { app, env } = appIn(h, values.app)
let server, browser
try {
  const left = Array.from({ length: +values.projects }, (_, i) => i)
  const add = async () => {
    for (let i; (i = left.shift()) !== undefined; ) {
      const root = h.dir('work', `project-${i}`)
      h.put(`work/project-${i}/package.json`, `{"name":"p${i}"}`)
      await app(['init', '--name', `project-${i}`, '--client', 'codex'], root)
    }
  }
  await Promise.all(Array.from({ length: 8 }, add))
  server = spawn(values.app, ['ui', '--no-browser'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await wait(server.stdout, /(http:\/\/\S+)/)
  const flags = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--window-size=1440,900',
  ]
  browser = spawn(chrome, [...flags, `--user-data-dir=${h.dir('chrome')}`, 'about:blank'], {
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  const { send, run } = await tab(await wait(browser.stderr, /listening on (\S+)/))
  await send('Performance.enable')
  await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: clock(values.at) })
  await send('Page.navigate', { url })
  await sleep(4000)

  const facts = async () =>
    Object.fromEntries((await send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const seconds = +values.seconds
  const menu = `[...document.querySelectorAll('nav button, nav a, aside button, aside a')]`
  const names = await run(`${menu}.filter((b) => b.offsetWidth).map((b) => b.textContent.trim())`)
  // The menu also has the projects. One of them is enough.
  const first = names.find((name) => name.startsWith('project-'))
  const pages = [...new Set(names)].filter((name) => name && (name === first || !/^project-/.test(name)))
  console.log(`${values.projects} projects, ${seconds} seconds for each page\n`)
  console.log('ms of processor time per second   all    style   layout   script')
  for (const name of pages.filter((name) => !values.page || name.startsWith(values.page))) {
    await run(`${menu}.find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click()`)
    await sleep(1500)
    const before = await facts()
    await sleep(seconds * 1000)
    const after = await facts()
    const cost = (key) => String(Math.round(((after[key] - before[key]) / seconds) * 1000)).padStart(6)
    const parts = ['TaskDuration', 'RecalcStyleDuration', 'LayoutDuration', 'ScriptDuration'].map(cost)
    console.log(name.slice(0, 30).padEnd(32) + parts.join('   '))
    // The search lies over the page that was open, and would stay there.
    for (const type of ['keyDown', 'keyUp'])
      await send('Input.dispatchKeyEvent', {
        type,
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
      })
  }
  await send('Browser.close')
} finally {
  // Only what this eval has started itself.
  for (const child of [browser, server])
    if (child?.exitCode === null) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])
      else child.kill()
    }
  await sleep(500)
  h.end()
}
