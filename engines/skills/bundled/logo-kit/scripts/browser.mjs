/*
 * Draws pages with the Chrome or Edge of this computer, without a window. The skills of Fledgent
 * share this file: every one has the same copy, and a test compares them.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const fail = (text) => {
  console.error('ERROR: ' + text)
  process.exit(1)
}
/** What a person should look at. Printed at the end, one line each. */
export const notes = []
export const note = (text) => notes.includes(text) || notes.push(text)
export const report = () => notes.forEach((text) => console.log('CHECK: ' + text))
/** Text in a page that turns bytes into text for the way back. */
export const text64 = `(bytes) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}`

export function browserPath() {
  const env = process.env
  const list = [
    env.CHROME_PATH,
    ...(process.platform === 'win32'
      ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((dir) =>
          dir
            ? [
                dir + '/Google/Chrome/Application/chrome.exe',
                dir + '/Microsoft/Edge/Application/msedge.exe',
              ]
            : [],
        )
      : process.platform === 'darwin'
        ? ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map(
            (name) => `/Applications/${name}.app/Contents/MacOS/${name}`,
          )
        : [
            'google-chrome',
            'google-chrome-stable',
            'microsoft-edge',
            'chromium',
            'chromium-browser',
          ].flatMap((name) => (env.PATH ?? '').split(':').map((dir) => dir + '/' + name))),
  ]
  return list.find((file) => file && fs.existsSync(file))
}

const place = 'fledgent-page-',
  day = 86400000
/** A browser that ends slowly may still hold a file. That is no reason to fail: `tidy` takes it later. */
const drop = (dir) => {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
  } catch {}
}
/** A run that was stopped from outside could not take its folder away. */
function tidy() {
  for (const name of fs.readdirSync(tmpdir()).filter((x) => x.startsWith(place)))
    try {
      const dir = path.join(tmpdir(), name)
      if (Date.now() - fs.statSync(dir).mtimeMs > day) drop(dir)
    } catch {}
}

/** Starts a browser of its own with an empty profile, and talks to it over a local connection. */
export async function openBrowser() {
  const file = browserPath()
  if (!file) fail('Chrome or Edge was not found. Set CHROME_PATH to the program file.')
  tidy()
  const profile = fs.mkdtempSync(path.join(tmpdir(), place))
  const child = spawn(
    file,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      '--allow-file-access-from-files',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      // The same pictures on every computer. With a graphics card, a still page also makes
      // every picture wait for up to a second.
      '--disable-gpu',
      '--enable-unsafe-swiftshader',
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-default-browser-check',
      '--no-first-run',
      ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  // Also when the script ends with an error.
  const leave = () => {
    child.kill()
    drop(profile)
  }
  process.once('exit', leave)
  const address = await new Promise((ok) => {
    let text = ''
    const late = setTimeout(() => fail('The browser did not start within a minute.'), 60000)
    child.stderr.on('data', (data) => {
      text += data
      const found = text.match(/ws:\/\/\S+/)
      if (!found) return
      clearTimeout(late)
      ok(found[0])
    })
    child.on('exit', () => fail('The browser ended at once:\n' + text.slice(-600)))
  })
  const socket = new WebSocket(address)
  await new Promise((ok) => (socket.onopen = ok))
  const waiting = new Map(),
    sessions = new Map()
  let last = 0
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) {
      const { ok, no } = waiting.get(m.id)
      waiting.delete(m.id)
      m.error ? no(Error(m.error.message)) : ok(m.result)
    } else sessions.get(m.sessionId)?.(m)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      waiting.set(++last, { ok, no })
      socket.send(JSON.stringify({ id: last, method, params, sessionId }))
    })
  return {
    async tab(url, width, height) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true })
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      const call = (method, params) => send(method, params, sessionId)
      let loaded
      sessions.set(sessionId, (m) => {
        if (m.method === 'Page.loadEventFired') loaded?.()
        if (m.method === 'Runtime.exceptionThrown') {
          const { exception, text } = m.params.exceptionDetails
          note('Script error: ' + (exception?.description ?? text).split('\n')[0])
        }
        if (m.method === 'Network.loadingFailed' && !m.params.canceled)
          note('A file did not load: ' + (names.get(m.params.requestId) ?? ''))
        if (m.method === 'Network.requestWillBeSent') names.set(m.params.requestId, m.params.request.url)
      })
      const names = new Map()
      await Promise.all(['Page', 'Runtime', 'Network'].map((name) => call(name + '.enable')))
      await call('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      })
      const done = new Promise((ok) => (loaded = ok))
      await call('Page.navigate', { url })
      await done
      /** Runs a function in the page. Its arguments travel as JSON. */
      const run = async (code, ...args) => {
        const r = await call('Runtime.evaluate', {
          expression: `(${code})(${args.map((x) => JSON.stringify(x)).join(',')})`,
          awaitPromise: true,
          returnByValue: true,
        })
        if (r.exceptionDetails)
          throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
        return r.result.value
      }
      const shoot = async (quality, scale) =>
        (
          await call('Page.captureScreenshot', {
            ...(quality ? { format: 'jpeg', quality } : { format: 'png' }),
            ...(scale && { clip: { x: 0, y: 0, ...scale } }),
            optimizeForSpeed: true,
          })
        ).data
      return { run, shoot, call }
    },
    async close() {
      child.removeAllListeners('exit')
      const ended = new Promise((ok) => child.on('exit', ok))
      await send('Browser.close').catch(() => child.kill())
      await ended
      process.removeListener('exit', leave)
      drop(profile)
    },
  }
}

/**
 * Pictures side by side, so that one look is enough for all of them. Runs in a page and gives a PNG:
 * `list` holds `{ name, data }` with JPEG data, `line` a path to draw over each one, as points.
 */
export const sheet = `async (list, width, height, columns, w, line) => {
  const h = Math.round((w * height) / width), rows = Math.ceil(list.length / columns), gap = 12, head = 30
  columns = Math.min(list.length, columns)
  const canvas = new OffscreenCanvas(columns * (w + gap) + gap, rows * (h + gap + head) + gap)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#16191b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const [i, { name, data }] of list.entries()) {
    const x = gap + (i % columns) * (w + gap), y = gap + Math.floor(i / columns) * (h + gap + head)
    const blob = await (await fetch('data:image/jpeg;base64,' + data)).blob()
    ctx.drawImage(await createImageBitmap(blob), x, y + head, w, h)
    ctx.fillStyle = '#e8eeee'
    ctx.font = '600 17px system-ui, sans-serif'
    ctx.fillText(name, x + 2, y + 20)
    if (!line) continue
    ctx.strokeStyle = '#ff5a8a'
    ctx.setLineDash([6, 5])
    ctx.beginPath()
    for (const [a, b] of line) ctx.lineTo(x + (a * w) / width, y + head + (b * w) / width)
    ctx.closePath()
    ctx.stroke()
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return (${text64})(new Uint8Array(await blob.arrayBuffer()))
}`
