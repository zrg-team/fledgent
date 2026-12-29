#!/usr/bin/env node
/*
 * Extensions for Chrome and Edge without a build step. Needs Node.js 22 or later and Chrome or Edge,
 * nothing else. It uses a browser with an empty profile, never the one of the user.
 *
 *   ext.mjs new NAME       an extension to start from, in extensions/NAME
 *   ext.mjs icons DIR      the PNG icons from DIR/icon.svg
 *   ext.mjs check DIR      the manifest, permissions, rules of the store, and whether it really loads
 *   ext.mjs try DIR        does the steps in DIR/test/steps.txt in a real browser
 *   ext.mjs look DIR       pictures of its pages and of the steps, to look at
 *   ext.mjs pack DIR       a ZIP file for the store or for a colleague
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { browserPath, fail, note, notes, openBrowser, report } from './browser.mjs'
import { walk } from './steps.mjs'
import { board, desktop, survey } from './survey.mjs'

const here = import.meta.dirname
const [command, target] = process.argv.slice(2)
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const sizes = [16, 32, 48, 128]
/** A popup gets no larger than this in Chrome. */
const popup = { width: 400, height: 600, mobile: false }
/** Only for work on the extension, so not a part of it. */
const inside = (name) => !/^(?:test|look|node_modules)\//.test(name) && !/(?:^|\/)\./.test(name) && !/\.(?:zip|pem|crx|md)$/.test(name) // prettier-ignore

/** File by file: cpSync of Node 22 goes wrong on Windows when a folder has accents in its name. */
function copy(from, to) {
  fs.mkdirSync(to, { recursive: true })
  for (const x of fs.readdirSync(from, { withFileTypes: true })) {
    const [a, b] = [path.join(from, x.name), path.join(to, x.name)]
    if (x.isDirectory()) copy(a, b)
    else fs.copyFileSync(a, b)
  }
}
function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as reading-time.')
  const dir = path.resolve('extensions', target)
  if (fs.existsSync(path.join(dir, 'manifest.json'))) fail(dir + ' has an extension already.')
  copy(path.join(here, 'start'), dir)
  for (const name of filesOf(dir)) {
    const file = path.join(dir, name)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('{name}', target))
  }
  console.log('Made ' + path.relative('.', dir))
  console.log('Next: icons, then build it, then check, try and look.')
}
function filesOf(dir, base = '') {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((x) => {
    const name = base + x.name
    return x.isDirectory() ? filesOf(dir, name + '/') : [name]
  })
}
function read() {
  if (!target) fail('Name the folder of the extension, for example extensions/reading-time.')
  const dir = path.resolve(target),
    file = path.join(dir, 'manifest.json')
  if (!fs.existsSync(file)) fail('There is no manifest.json in ' + dir)
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    fail('manifest.json can not be read: ' + e.message)
  }
  return { dir, manifest, files: filesOf(dir).filter(inside) }
}

/** The browser with the extension in it. Extensions can only be loaded over this kind of line. */
async function start(own, click) {
  const program = browserPath()
  if (!program) fail('Chrome or Edge was not found. Set CHROME_PATH to the program file.')
  const profile = fs.mkdtempSync(path.join(tmpdir(), 'fledgent-ext-'))
  const child = spawn(
    program,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      '--user-data-dir=' + profile,
      '--disable-gpu',
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-default-browser-check',
      '--no-first-run',
      ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
  )
  let said = '',
    rest = '',
    last = 0
  const waiting = new Map(),
    sessions = new Map()
  child.stderr.on('data', (data) => (said = (said + data).slice(-2000)))
  child.on('exit', () => fail('The browser ended too early:\n' + said.slice(-600)))
  child.stdio[4].setEncoding('utf8')
  child.stdio[4].on('data', (data) => {
    const parts = (rest + data).split('\0')
    rest = parts.pop()
    for (const part of parts) {
      const m = JSON.parse(part)
      if (!m.id) {
        sessions.get(m.sessionId)?.(m)
        continue
      }
      const { ok, no } = waiting.get(m.id)
      waiting.delete(m.id)
      m.error ? no(Error(m.error.message)) : ok(m.result)
    }
  })
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      waiting.set(++last, { ok, no })
      child.stdio[3].write(JSON.stringify({ id: last, method, params, sessionId }) + '\0')
    })
  await Promise.race([
    send('Browser.getVersion'),
    wait(30000).then(() => fail('The browser did not answer within 30 seconds.')),
  ])
  let { dir } = own
  if (click && own.manifest.permissions?.includes('activeTab')) {
    // A click on the icon gives activeTab the right to read the page. A test can not click there, so a
    // copy of the extension gets that right. The files of the user stay as they are.
    dir = path.join(profile, 'extension')
    for (const name of own.files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.copyFileSync(path.join(own.dir, name), path.join(dir, name))
    }
    const manifest = { ...own.manifest, host_permissions: ['<all_urls>'] }
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest))
  }
  const { id } = await send('Extensions.loadUnpacked', { path: dir }).catch((e) => {
    child.removeAllListeners('exit')
    child.kill()
    fail('Chrome does not take this extension: ' + e.message)
  })
  const base = `chrome-extension://${id}/`

  async function attach(targetId, name) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const call = (method, params) => send(method, params, sessionId)
    sessions.set(sessionId, async (m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        const { exception, text } = m.params.exceptionDetails
        note(
          `${name}: script error: ` + (exception?.description ?? text).split('\n').slice(0, 2).join(' '),
        )
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        note(
          `${name}: ` +
            m.params.args
              .map((x) => x.value ?? x.description)
              .join(' ')
              .slice(0, 200),
        )
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !instead.size)
        note(`${name}: ${m.params.entry.text.slice(0, 240)}`)
      if (m.method === 'Fetch.requestPaused') answer(call, m.params)
    })
    await Promise.all([call('Runtime.enable'), call('Log.enable').catch(() => {})])
    const run = async (code, ...args) => {
      const r = await call('Runtime.evaluate', {
        expression: `(${code})(${args.map((x) => JSON.stringify(x)).join(',')})`,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      })
      if (r.exceptionDetails)
        throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    const shoot = async (quality) =>
      (await call('Page.captureScreenshot', quality ? { format: 'jpeg', quality } : { format: 'png' }))
        .data
    return { run, shoot, call, targetId }
  }
  /** Web addresses that a local file answers, so that a test needs neither the network nor a login. */
  const instead = new Map()
  async function answer(call, { requestId, request, resourceType }) {
    const file = instead.get(request.url.split('#')[0])
    if (file)
      return call('Fetch.fulfillRequest', {
        ...{ requestId, responseCode: 200 },
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: fs.readFileSync(file).toString('base64'),
      })
    // A page that stands in for another one loads nothing from the real one.
    if (instead.size && resourceType !== 'Document' && !request.url.startsWith('chrome-extension:'))
      return call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {})
    return call('Fetch.continueRequest', { requestId }).catch(() => {})
  }
  async function open(url, screen = desktop, file, background = false) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', background })
    const tab = await attach(targetId, url.startsWith(base) ? url.slice(base.length) : 'page')
    await tab.call('Page.enable')
    await tab.call('Emulation.setDeviceMetricsOverride', {
      ...screen,
      deviceScaleFactor: screen.width < 801 ? 2 : 1,
    })
    if (file) {
      instead.set(url, file)
      await tab.call('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    }
    const { errorText } = await tab.call('Page.navigate', { url })
    if (errorText) throw Error(`${url} does not open: ${errorText}`)
    for (
      let i = 0;
      i < 80 && !(await tab.run(`() => document.readyState === 'complete'`).catch(() => false));
      i++
    )
      await wait(80)
    await wait(350)
    return tab
  }
  async function worker() {
    for (let i = 0; i < 25; i++) {
      const { targetInfos } = await send('Target.getTargets')
      const found = targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(base))
      if (found) return attach(found.targetId, 'service worker')
      await wait(120)
    }
  }
  return {
    base,
    open,
    worker,
    front: (tab) => send('Target.activateTarget', { targetId: tab.targetId }),
    async close() {
      child.removeAllListeners('exit')
      const ended = new Promise((ok) => child.on('exit', ok))
      await send('Browser.close').catch(() => child.kill())
      await ended
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
    },
  }
}

const pagesOf = (m) =>
  [
    ['popup', m.action?.default_popup, popup],
    ['options', m.options_ui?.page ?? m.options_page, desktop],
    ['side panel', m.side_panel?.default_path, { width: 400, height: 800, mobile: false }],
    ['new tab', m.chrome_url_overrides?.newtab, desktop],
  ].filter(([, file]) => file)

/** What a permission is for, by the parts of `chrome` that need it. */
const needs = {
  alarms: /chrome\.alarms\b/, bookmarks: /chrome\.bookmarks\b/, contextMenus: /chrome\.contextMenus\b/, cookies: /chrome\.cookies\b/,
  downloads: /chrome\.downloads\b/, history: /chrome\.history\b/, notifications: /chrome\.notifications\b/, offscreen: /chrome\.offscreen\b/,
  scripting: /chrome\.scripting\b/, sidePanel: /chrome\.sidePanel\b/, storage: /chrome\.storage\b/, tabGroups: /chrome\.tabGroups\b/,
  webNavigation: /chrome\.webNavigation\b/, topSites: /chrome\.topSites\b/, tts: /chrome\.tts\b/, idle: /chrome\.idle\b/,
  identity: /chrome\.identity\b/, declarativeNetRequest: /chrome\.declarativeNetRequest\b/, clipboardWrite: /execCommand\(\s*['"]copy/,
} // prettier-ignore

function readable({ dir, manifest: m, files }) {
  const code = files
    .filter((f) => /\.(?:js|mjs|html|css)$/.test(f))
    .map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])
  const all = code.map(([, text]) => text).join('\n')
  if (m.manifest_version !== 3)
    note('manifest_version has to be 3. Chrome does not run older ones any more.')
  if (!m.name || m.name.length > 75) note('The name is missing or longer than 75 letters.')
  if (!m.description) note('There is no description. The store needs one.')
  else if (m.description.length > 132)
    note(`The description has ${m.description.length} letters, the store takes 132.`)
  if (!/^\d+(\.\d+){0,3}$/.test(m.version ?? ''))
    note('The version looks like 1.0.0, with numbers only.')
  for (const size of sizes)
    if (!m.icons?.[size]) note(`There is no icon of ${size} px. Draw icon.svg and run icons.`)
  const named = [
    ...Object.values(m.icons ?? {}),
    ...Object.values(typeof m.action?.default_icon === 'object' ? m.action.default_icon : {}),
    ...pagesOf(m).map(([, file]) => file),
    m.background?.service_worker,
    ...(m.content_scripts ?? []).flatMap((c) => [...(c.js ?? []), ...(c.css ?? [])]),
  ]
  for (const name of new Set(named.filter(Boolean)))
    if (!files.includes(name.replace(/^\//, '').split(/[?#]/)[0]))
      note('The manifest names a file that is not there: ' + name)
  const asked = [...(m.permissions ?? []), ...(m.optional_permissions ?? [])]
  for (const [name, used] of Object.entries(needs)) {
    if (used.test(all) && !asked.includes(name) && name !== 'clipboardWrite')
      note(`The code uses chrome.${name}, but the permission "${name}" is not in the manifest.`)
    if (!used.test(all) && asked.includes(name))
      note(`The permission "${name}" is not used. The store rejects that.`)
  }
  const hosts = [
    ...(m.host_permissions ?? []),
    ...(m.content_scripts ?? []).flatMap((c) => c.matches ?? []),
  ]
  if (hosts.some((h) => h === '<all_urls>' || /^(?:\*|https?):\/\/\*\/\*$/.test(h)))
    note(
      'It can read every website. People are warned about that. Name the websites, or use activeTab with a click.',
    )
  if (asked.includes('tabs') && !/\.(?:url|title|favIconUrl)\b/.test(all))
    note('The permission "tabs" is only for reading addresses and titles.')
  for (const [name, text] of code) {
    if (/\b(?:eval|new Function)\s*\(/.test(text))
      note(`${name}: code made from text (eval) does not run in an extension.`)
    if (
      /<script[^>]+src=["']https?:|import\s*\(?\s*["']https?:|importScripts\(\s*["']https?:/.test(text)
    )
      note(`${name}: loads code from the internet. The store forbids it.`)
    if (name.endsWith('.html')) {
      if (/<script(?![^>]*\bsrc=)[^>]*>\s*\S/.test(text))
        note(`${name}: a script inside the page does not run. Put it into a file.`)
      if (/\son(?:click|change|input|submit|load|key\w+)\s*=/i.test(text))
        note(`${name}: onclick and similar do not run. Use addEventListener.`)
    }
    if (/\.innerHTML\s*\+?=(?!\s*['"`]\s*['"`])/.test(text))
      note(`${name}: innerHTML can turn text of a website into code. Use textContent and append.`)
    if (name === m.background?.service_worker && /\b(?:window|document|localStorage)\s*\./.test(text))
      note(`${name}: a service worker has no window, document or localStorage.`)
    if (name === m.background?.service_worker && /\bset(?:Interval|Timeout)\s*\([^)]*\d{5,}/.test(text))
      note(
        `${name}: the service worker ends after 30 seconds of rest. Use chrome.alarms for long waits.`,
      )
  }
}

async function check() {
  const own = read()
  readable(own)
  const { manifest: m, dir } = own
  const browser = await start(own)
  if (m.background?.service_worker && !(await browser.worker()))
    note('The service worker does not start. Look for an error in its first lines.')
  for (const [name, file, screen] of pagesOf(m)) {
    const tab = await browser.open(browser.base + file.replace(/^\//, ''), screen)
    const page = await tab.run(survey)
    if (!page.texts.length) note(`${name}: the page is empty.`)
    if (page.wide > screen.width + 2)
      note(`${name}: ${page.wide} px wide, but there is room for ${screen.width}.`)
    if (name === 'popup' && page.high > 600)
      note(`popup: ${page.high} px high. Chrome shows 600 and a scroll bar.`)
    for (const c of page.controls)
      if (!c.name) note(`${name}: a ${c.tag} has no name. Add a label or aria-label.`)
    for (const x of page.texts)
      if (x.size < 12) note(`${name}: small text (${x.size} px): "${x.text.slice(0, 40)}"`)
  }
  await browser.close()
  console.log(`${m.name} ${m.version}: Chrome loads it. ${own.files.length} files, permissions: ${[...(m.permissions ?? []), ...(m.host_permissions ?? [])].join(', ') || 'none'}`) // prettier-ignore
  if (!fs.existsSync(path.join(dir, 'test', 'steps.txt')))
    note('There is no test/steps.txt. Nobody has tried whether it works.')
  report()
  if (!notes.length) console.log('No problems found. Now run try and look.')
}

/** Chrome makes a popup as large as its content, up to 800 by 600. */
async function fit(tab) {
  const [w, h] = await tab.run(`() => {
    const r = document.body.getBoundingClientRect(), s = getComputedStyle(document.body)
    return [r.width + parseFloat(s.marginLeft) + parseFloat(s.marginRight), r.bottom + parseFloat(s.marginBottom)].map(Math.ceil)
  }`)
  return { width: Math.min(800, Math.max(60, w)), height: Math.min(600, Math.max(60, h)), mobile: false }
}
/** Everything that the steps can do besides clicking and typing. */
async function play(browser, own) {
  const { manifest: m, dir } = own
  const test = path.join(dir, 'test'),
    first = await browser.open('about:blank')
  let page
  const opened = {
    ...{ dir: test, url: 'about:blank', tab: first },
    size: async (screen) => {
      await opened.tab.call('Emulation.setDeviceMetricsOverride', {
        ...screen,
        deviceScaleFactor: screen.width < 801 ? 2 : 1,
      })
      await wait(100)
    },
    colors: (scheme) =>
      opened.tab.call('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      }),
  }
  const show = (name) => async () => {
    const found = pagesOf(m).find(([id]) => id === name)
    if (!found) throw Error(`the extension has no ${name}`)
    // The page stays in front, so chrome.tabs.query finds it, as it does when a user opens the popup.
    if (page) await browser.front(page)
    opened.tab = await browser.open(
      browser.base + found[1].replace(/^\//, ''),
      found[2],
      undefined,
      !!page,
    )
    opened.screen = found[2]
    if (name === 'popup') await opened.size((opened.screen = await fit(opened.tab)))
    await wait(200)
  }
  const more = {
    /** page "https://news.example/a" = "news.html" answers with a file of the test folder. */
    async page({ what, value }) {
      const file = value && path.join(test, value)
      if (file && !fs.existsSync(file)) throw Error('there is no file test/' + value)
      const url = /^https?:/.test(what)
        ? new URL(what).href
        : fail('page needs an address such as "https://example.com/"')
      opened.tab = page = await browser.open(url, desktop, file)
      opened.screen = desktop
    },
    popup: show('popup'),
    options: show('options'),
    panel: show('side panel'),
    newtab: show('new tab'),
    async back() {
      if (!page) throw Error('no page was opened')
      opened.tab = page
      opened.screen = desktop
      await browser.front(page)
      await wait(150)
    },
    async reload() {
      await opened.tab.call('Page.reload')
      await wait(600)
    },
    async clear() {
      const tab = await browser.open(browser.base + 'manifest.json')
      await tab
        .run(
          '() => chrome.storage && Promise.all([chrome.storage.local.clear(), chrome.storage.sync.clear()])',
        )
        .catch(() => {})
    },
  }
  return { opened, ...(await walk(opened, more)) }
}
async function save(pictures, file) {
  // The pictures are put together in a clean browser, because pages can forbid it.
  const plain = await openBrowser(),
    tab = await plain.tab('about:blank', 400, 300)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(await tab.run(board, pictures), 'base64'))
  await plain.close()
  console.log(path.relative('.', file))
}
async function attempt() {
  const own = read(),
    browser = await start(own, true)
  if (own.manifest.background) await browser.worker()
  const { bad, pictures, count } = await play(browser, own)
  await browser.close()
  if (bad) await save(pictures.slice(-1), path.join(own.dir, 'look', 'stopped.png'))
  report()
  if (bad)
    fail(
      `Step in line ${bad.number} did not work. Look at the picture, repair the extension or the step.`,
    )
  console.log(`All ${count} steps work.`)
}
async function look() {
  const own = read(),
    browser = await start(own, true),
    pictures = []
  for (const [name, file, screen] of pagesOf(own.manifest)) {
    const tab = await browser.open(browser.base + file.replace(/^\//, ''), screen)
    if (name === 'popup') {
      Object.assign(screen, await fit(tab))
      await tab.call('Emulation.setDeviceMetricsOverride', {
        ...screen,
        deviceScaleFactor: screen.width < 801 ? 2 : 1,
      })
      await wait(120)
    }
    pictures.push({ name, data: await tab.shoot(88), ...screen })
  }
  if (fs.existsSync(path.join(own.dir, 'test', 'steps.txt'))) {
    const { pictures: more, bad } = await play(browser, own)
    pictures.push(...more)
    if (bad) note(`The step in line ${bad.number} did not work.`)
  }
  await browser.close()
  if (!pictures.length) fail('There is nothing to see: no page and no steps with a picture.')
  await save(pictures, path.join(own.dir, 'look', 'sheet.png'))
  report()
}

async function icons() {
  const { dir, manifest } = read(),
    file = path.join(dir, 'icon.svg')
  if (!fs.existsSync(file)) fail('There is no icon.svg in ' + dir)
  const svg = fs.readFileSync(file, 'utf8')
  if (!/viewBox=/.test(svg)) fail('icon.svg needs a viewBox.')
  const browser = await openBrowser()
  fs.mkdirSync(path.join(dir, 'icons'), { recursive: true })
  const tab = await browser.tab('about:blank', 128, 128)
  await tab.call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  for (const size of sizes) {
    await tab.call('Emulation.setDeviceMetricsOverride', {
      width: size,
      height: size,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await tab.run(
      `async (svg, size) => {
      const img = new Image(size, size)
      img.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
      await img.decode()
      document.documentElement.style.background = 'none'
      document.body.style.cssText = 'margin:0;overflow:hidden;background:none'
      img.style.display = 'block'
      document.body.replaceChildren(img)
    }`,
      svg,
      size,
    )
    fs.writeFileSync(path.join(dir, 'icons', size + '.png'), Buffer.from(await tab.shoot(), 'base64'))
  }
  await browser.close()
  manifest.icons = Object.fromEntries(sizes.map((s) => [s, `icons/${s}.png`]))
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(`icons/${sizes.join('.png, ')}.png, and their lines in manifest.json`)
}

/** A plain ZIP file, with the manifest at its top level as the store wants it. */
function pack() {
  const { dir, manifest, files } = read()
  readable({ dir, manifest, files })
  const parts = [],
    list = []
  let at = 0
  for (const name of files.filter((f) => f !== 'icon.svg')) {
    const data = fs.readFileSync(path.join(dir, name)),
      small = zlib.deflateRawSync(data),
      title = Buffer.from(name)
    const head = Buffer.alloc(26)
    head.writeUInt16LE(20, 0)
    head.writeUInt16LE(0x800, 2)
    head.writeUInt16LE(8, 4)
    head.writeUInt16LE(0x5a21, 8) // a fixed date, so that the same files give the same ZIP
    head.writeUInt32LE(zlib.crc32(data), 10)
    head.writeUInt32LE(small.length, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(title.length, 22)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, title, small)
    const end = Buffer.alloc(16)
    end.writeUInt32LE(at, 12)
    list.push(Buffer.from('PK\x01\x02\x14\0', 'latin1'), head, end.subarray(2), title)
    at += 30 + title.length + small.length
  }
  const table = Buffer.concat(list),
    end = Buffer.alloc(18),
    count = list.length / 4
  end.writeUInt16LE(count, 4)
  end.writeUInt16LE(count, 6)
  end.writeUInt32LE(table.length, 8)
  end.writeUInt32LE(at, 12)
  const file = path.join(path.dirname(dir), `${path.basename(dir)}-${manifest.version}.zip`)
  fs.writeFileSync(file, Buffer.concat([...parts, table, Buffer.from('PK\x05\x06', 'latin1'), end]))
  console.log(
    `${path.relative('.', file)}  ${count} files, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`,
  )
  report()
}

const commands = { new: create, icons, check, try: attempt, look, pack }
if (!commands[command]) {
  console.log(
    fs
      .readFileSync(import.meta.filename, 'utf8')
      .match(/\/\*([\s\S]*?)\*\//)[1]
      .replace(/^ \* ?/gm, ''),
  )
  process.exit(command ? 1 : 0)
}
try {
  await commands[command]()
} catch (e) {
  fail(e.message)
}
process.exit(0)
