// Installs one version of the app, updates it to the next, and looks whether everything is as it
// should be. It installs and removes the real app, so it only runs on a machine of GitHub that is
// thrown away afterwards, see `.github/workflows/try-update.yml`.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { partsOf } from './release.mjs'
import { atLogin, tryIcon } from './try-icon.mjs'
import { currentVersion } from './version.mjs'

if (process.env.GITHUB_ACTIONS !== 'true')
  throw Error('This installs an app, so it only runs on GitHub.')
const { platform } = process,
  windows = platform === 'win32',
  mac = platform === 'darwin'
const old = '0.0.0',
  next = currentVersion(),
  desk = 'apps/desktop/src-tauri',
  out = path.resolve('trial'),
  port = { page: 9345, release: 9346 }
const began = Date.now()
const log = (...x) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6) + ' s', ...x)
let failed = 0
function check(what, good, more = '') {
  if (!good) failed++
  log(good ? 'ok    ' : 'FAILED', what, more)
}
async function until(what, look, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) {
    const found = await look()
    if (found) return found
  }
  throw Error(`Waited ${seconds} seconds for ${what}`)
}

fs.mkdirSync(out, { recursive: true })
const cli = path.resolve('node_modules/@tauri-apps/cli/tauri.js')
const tauri = (args, more) =>
  execFileSync(process.execPath, [cli, ...args], {
    ...{ cwd: 'apps/desktop', stdio: ['ignore', 'inherit', 'inherit'] },
    env: { ...process.env, ...more },
  })

/** Builds a version that asks this script for the next one. Returns what an installed app takes. */
function make(version) {
  const window = { title: 'Fledgent', width: 1000, height: 700 }
  if (windows)
    window.additionalBrowserArgs = `--remote-debugging-port=${port.page} --remote-allow-origins=*`
  const settings = {
    version,
    app: { windows: [window] },
    plugins: {
      updater: {
        endpoints: [`http://127.0.0.1:${port.release}/latest.json`],
        pubkey: fs.readFileSync(`${out}/key.pub`, 'utf8').trim(),
        dangerousInsecureTransportProtocol: true,
      },
    },
    bundle: { windows: { nsis: { compression: 'none' } } },
  }
  fs.writeFileSync(`${out}/settings.json`, JSON.stringify(settings))
  const kind = windows ? 'nsis' : mac ? 'app' : 'deb'
  const configs = ['bundle.json', 'release.json', `${out}/settings.json`].flatMap((x) => ['--config', x])
  // Only the page in Windows can be asked from outside. Elsewhere the app goes all the way by itself.
  const more = windows ? [] : ['--features', 'trial']
  tauri(['build', '--bundles', kind, ...configs, ...more], {
    TAURI_SIGNING_PRIVATE_KEY: fs.readFileSync(`${out}/key`, 'utf8'),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '',
  })
  const { target, update } = partsOf({ ...process, version })
  const from = `${desk}/target/release/bundle/${update.from}`,
    file = `${out}/${version}-${path.basename(update.from)}`
  fs.copyFileSync(from, file)
  return { target, file, signature: fs.readFileSync(`${from}.sig`, 'utf8').trim() }
}
if (!fs.existsSync(`${out}/key`)) tauri(['signer', 'generate', '--ci', '-w', `${out}/key`])
const runtime = `${desk}/runtime`
fs.writeFileSync(`${runtime}/first.txt`, 'Only the first version has this.')
const first = make(old)
fs.rmSync(`${runtime}/first.txt`)
fs.writeFileSync(`${runtime}/second.txt`, 'Only the second version has this.')
if (windows)
  for (const name of fs.readdirSync(runtime).filter((name) => name.endsWith('.exe')))
    fs.appendFileSync(`${runtime}/${name}`, 'second')
const second = make(next)
log('Both versions are built.')

/** Where the releases are. `damaged` changes one bit of the download. */
let damaged = false
const server = http.createServer(async (question, answer) => {
  if (question.url === '/latest.json')
    return answer.end(
      JSON.stringify({
        version: next,
        notes: '- **One click** downloads it\n- Reload opens it',
        platforms: {
          [second.target]: { url: `http://127.0.0.1:${port.release}/app`, signature: second.signature },
        },
      }),
    )
  const body = fs.readFileSync(second.file),
    piece = Math.ceil(body.length / 20)
  if (damaged) body[body.length >> 1] ^= 1
  answer.writeHead(200, { 'Content-Length': body.length })
  for (let at = 0; at < body.length; at += piece) {
    answer.write(body.subarray(at, at + piece))
    await sleep(100)
  }
  answer.end()
})
server.listen(port.release, '127.0.0.1')

// Installing the first version, the way that somebody who downloads it does it.
let app, dir
if (windows) {
  const home = path.join(process.env.LOCALAPPDATA, 'Fledgent')
  check('the first version is installed', spawnSync(first.file, ['/S']).status === 0)
  ;[app, dir] = [path.join(home, 'fledgent.exe'), path.join(home, 'runtime')]
} else if (mac) {
  execFileSync('tar', ['-xzf', first.file, '-C', '/Applications'])
  const home = '/Applications/Fledgent.app/Contents'
  ;[app, dir] = [`${home}/MacOS/fledgent`, `${home}/Resources/runtime`]
} else {
  execFileSync('sudo', ['dpkg', '-i', first.file], { stdio: 'inherit' })
  ;[app, dir] = ['/usr/bin/fledgent', '/usr/lib/Fledgent/runtime']
}
check('its programs are there', fs.existsSync(path.join(dir, 'first.txt')), dir)
const end = windows ? '.exe' : ''
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const programs = fs.readdirSync(dir).filter((name) => name.startsWith('fledgent-'))
const before = programs.map((name) => hash(path.join(dir, name)))

// What goes on when the window closes: a session in a terminal, a project that waits, and Python.
const running = []
function start(name, file, args, input) {
  const child = spawn(path.join(dir, file), args, { cwd: dir, stdio: ['pipe', 'pipe', 'ignore'] })
  if (input) child.stdin.write(JSON.stringify(input) + '\n')
  running.push({ name, child })
  return child
}
start('wait', `fledgent-wait${end}`, ['rest'])
start('python', windows ? 'python/python.exe' : 'python/bin/python3', [
  '-c',
  'import time; time.sleep(900)',
])
const terminal = start('terminal', `fledgent-term${end}`, [], {
  run: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
  ...{ cwd: os.homedir(), cols: 80, rows: 24, key: 'key', proof: 'proof', bound: false },
})
const said = await new Promise((resolve) =>
  terminal.stdout.once('data', (text) => resolve(String(text))),
)
check('a session runs in a terminal', JSON.parse(said).port > 0)
const alive = () => running.every(({ child }) => child.exitCode === null && child.signalCode === null)

/** The page of the window, which is asked like in the tools of a browser. */
async function page() {
  const [found] = await until('the window', async () => {
    const list = await fetch(`http://127.0.0.1:${port.page}/json`).then(
      (x) => x.json(),
      () => [],
    )
    const pages = list.filter((x) => x.type === 'page')
    return pages.length && pages
  })
  const socket = new WebSocket(found.webSocketDebuggerUrl),
    waiting = new Map()
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }))
  socket.onmessage = ({ data }) => {
    const { id, result } = JSON.parse(data)
    waiting.get(id)?.(result)
  }
  let last = 0
  const send = (method, params) =>
    new Promise((resolve) => {
      waiting.set(++last, resolve)
      socket.send(JSON.stringify({ id: last, method, params }))
    })
  async function run(expression) {
    const answer = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (answer.exceptionDetails) throw Error(answer.exceptionDetails.exception?.description)
    return answer.result.value
  }
  return {
    run,
    news: () => run(`window.__TAURI_INTERNALS__.invoke('update_state')`),
    async click(label) {
      const found = `[...document.querySelectorAll('button')].find((x) => x.innerText.trim() === '${label}')`
      await until(`the button ${label}`, () => run(`!!${found}`))
      // The window can be gone before it answers.
      await run(`void setTimeout(() => ${found}.click())`)
    },
    async picture(name) {
      await sleep(600)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(`${out}/${name}.png`, Buffer.from(data, 'base64'))
    },
  }
}
const short = ({ notes: _, ...news }) => JSON.stringify(news)

/** Every step with a click, like a person. */
async function byHand() {
  spawn(app, [], { detached: true, stdio: 'ignore' }).unref()
  let window = await page()
  const message = `document.querySelector('.toast')?.innerText`
  const text = await until('the message', () => window.run(message))
  check('the app says so when it opens', text.includes(next), text.replace(/\n+/g, ' | '))
  await window.picture('1-message')
  const over = async () => {
    const news = await window.news()
    return news.stage !== 'loading' && news
  }
  damaged = true
  await window.run(`document.querySelector('.noticeButton').click()`)
  await window.picture('2-available')
  await window.click('Update')
  await sleep(700)
  await window.picture('3-download')
  const refused = await until('the end of the damaged download', over)
  check('a download that somebody changed is refused', refused.failed?.at === 'loading', short(refused))
  await window.picture('4-refused')
  damaged = false
  await window.click('Try again')
  await sleep(500)
  const ready = await until('the end of the download', over)
  check('the right one waits for Reload', ready.stage === 'ready', short(ready))
  await window.picture('5-ready')
  const clicked = Date.now()
  await window.click('Reload')
  await until('the end of the old window', () =>
    fetch(`http://127.0.0.1:${port.page}/json`).then(
      () => false,
      () => true,
    ),
  )
  window = await page()
  const now = await until('the new version', () => window.news().catch(() => undefined))
  const took = ((Date.now() - clicked) / 1000).toFixed(1)
  check('the new version opens by itself', now.current === next, `${took} s after the click`)
  await until('its own look', async () => (await window.news()).stage === 'idle')
  await window.picture('6-new-version')
  // In a small window the menu has no words.
  await window.run(`[...document.querySelectorAll('.sideItem')].at(-1).click()`)
  await window.picture('7-settings')
  await tryIcon({ out, check, log, until }, dir)
}
/** The app goes on alone, and writes down each step. */
async function byItself() {
  const diary = `${out}/steps.txt`
  const env = { ...process.env, FLEDGENT_TRIAL: diary }
  // The screen would end with the first window, before the new one opens.
  const stay = ['sh', '-c', '"$0"; sleep 600', app]
  // On a Mac like a click does it. One that a script starts is treated in another way there.
  const click = ['open', '--env', `FLEDGENT_TRIAL=${diary}`, '/Applications/Fledgent.app']
  const [file, ...args] = mac ? click : ['xvfb-run', '-a', 'dbus-run-session', ...stay]
  const window = spawn(file, args, { env, detached: true, stdio: 'inherit' })
  const steps = () => (fs.existsSync(diary) ? fs.readFileSync(diary, 'utf8').trim().split('\n') : [])
  const clock = Date.now()
  await until('the new version', () => steps().includes(`idle ${next}`), 120).catch((e) =>
    log(e.message),
  )
  log(steps().join(' → '))
  log(
    String(spawnSync('ps', ['-eo', 'pid,ppid,etime,args']).stdout)
      .match(/.*[Ff]ledgent.*/g)
      ?.join('\n'),
  )
  check('the new version opens by itself', steps().includes(`idle ${next}`), `${Date.now() - clock} ms`)
  // The page needs a moment on these machines, and a white window would be a mistake.
  await sleep(10_000)
  if (!mac) {
    const auth = String(spawnSync('ps', ['-eo', 'args']).stdout).match(/-auth (\S+)/)?.[1]
    const screen = { ...process.env, DISPLAY: ':99', XAUTHORITY: auth }
    spawnSync('import', ['-window', 'root', `${out}/new-version.png`], { env: screen, stdio: 'inherit' })
  }
  if (mac) {
    spawnSync('screencapture', ['-x', `${out}/new-version.png`])
    const signed = spawnSync('codesign', ['--verify', '--strict', '/Applications/Fledgent.app'])
    check('its signature is whole', signed.status === 0, String(signed.stderr).trim())
  }
  await tryIcon({ out, check, log, until }, dir)
  try {
    process.kill(-window.pid)
  } catch {}
  spawnSync('pkill', ['-x', 'fledgent'])
}
try {
  await (windows ? byHand() : byItself())
  check('what was running goes on', alive(), running.map(({ name }) => name).join(', '))
  const has = (name) => fs.existsSync(path.join(dir, name))
  check('only the files of the new version are there', !has('first.txt') && has('second.txt'))
  if (windows)
    check(
      'every program is the new one',
      programs.every((name, i) => hash(path.join(dir, name)) !== before[i]),
      `${programs.length} programs`,
    )
} catch (e) {
  check('no surprises', false, e.stack)
} finally {
  running.forEach(({ child }) => child.kill())
}
if (windows) {
  const home = path.dirname(app)
  await sleep(1000)
  // It starts a copy of itself and comes back at once.
  spawnSync(path.join(home, 'uninstall.exe'), ['/S'])
  await until('the end of the uninstaller', () => !fs.existsSync(app)).catch((e) => log(e.message))
  await sleep(3000)
  const left = fs.existsSync(home) ? fs.readdirSync(home, { recursive: true }) : []
  check('nothing starts with the computer any more', !atLogin(), atLogin())
  check('the uninstaller leaves no old programs', !left.some((x) => x.endsWith('.old')), left.join(', '))
}
log(failed ? `${failed} checks failed` : 'The update works.')
process.exit(failed ? 1 : 0)
