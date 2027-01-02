import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { build } from 'esbuild'
import { remove } from './program.mjs'

const windows = process.platform === 'win32'
const program = path.resolve('dist/fledgent-tray' + (windows ? '.exe' : ''))
const words = {
  open: 'Open Fledgent',
  quit: 'Quit',
  chat: 'Team chat',
  waiting: '{title} needs you',
  working: ['1 session is working', '{count} sessions are working'],
  news: { waiting: 'Needs your answer', done: 'Has finished', failed: 'Closed with an error' },
}
const now = (working) => ({
  sessions: Array.from({ length: working }, (_, i) => ({ id: `${i}`, name: 'A', mood: 'working' })),
})

/** Code of the page, put together like the build does it. */
async function load(contents, setup = '') {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: 'apps/ui/src', loader: 'tsx' },
    banner: { js: setup },
    jsx: 'automatic',
    ...{
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
}
async function until(look, what) {
  // A busy computer can take seconds for a click.
  for (let i = 0; i < 300; i++) {
    const found = await look()
    if (found) return found
    await sleep(50)
  }
  assert.fail('waited for ' + what)
}
/** A stand-in for the window that notes each start. */
function standIn(at) {
  const opened = at('opened.txt')
  const app = at(windows ? 'window.cmd' : 'window.sh')
  const text = windows ? `@echo x>>"${opened}"\r\n` : `#!/bin/sh\necho x >> "${opened}"\n`
  fs.writeFileSync(app, text, { mode: 0o755 })
  const times = () =>
    fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n').length : 0
  return { app, text, times, opened }
}
const home = () => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'fl-tray-test-')))
  return { base, at: (name) => path.join(base, name) }
}
const gone = (tray) => tray.exitCode !== null || tray.signalCode !== null
/** The program with a home of its own. */
async function world(t) {
  const { base, at } = home(),
    { app, text, times, opened } = standIn(at)
  const moved = at(windows ? 'moved.cmd' : 'moved.sh')
  fs.writeFileSync(moved, text.replace(opened, moved + '.txt'), { mode: 0o755 })
  const env = { ...process.env, FLEDGENT_HOME: at('data'), CLAUDE_CONFIG_DIR: at('claude') }
  Object.assign(env, { CODEX_HOME: at('codex'), XDG_DATA_HOME: at('share') })
  const tray = spawn(program, [], { env, stdio: ['pipe', 'pipe', 'inherit'] }),
    file = at('tray.json')
  t.after(async () => {
    tray.kill()
    await until(() => gone(tray), 'its end')
    remove(base)
  })
  tray.stdin.write(JSON.stringify({ app, file }) + '\n')
  const said = await new Promise((done) => tray.stdout.once('data', (text) => done(String(text))))
  const place = JSON.parse(said)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), place)
  if (!windows) assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  return {
    ...{ tray, file, place, moved },
    opened: times,
    async window(say) {
      const socket = net.connect(place.port, '127.0.0.1'),
        heard = []
      let over = false
      socket.on('data', (text) => heard.push(...String(text).trim().split('\n').map(JSON.parse)))
      socket.on('close', () => (over = true)).on('error', () => {})
      const x = {
        heard,
        over: () => over,
        say: (what) => socket.write(JSON.stringify(what) + '\n'),
        close: () => socket.end(),
      }
      x.say({ key: place.key, ...say })
      return x
    },
  }
}

test('only a window that knows the word is heard', { timeout: 30000 }, async (t) => {
  const w = await world(t)
  const stranger = await w.window({ key: 'another', quit: true })
  await until(stranger.over, 'the stranger to be sent away')
  assert.equal(w.tray.exitCode, null)
  const own = await w.window({ words, now: now(0) })
  await sleep(200)
  assert.equal(own.over(), false)
  // The user has turned the icon off, or a newer version takes over.
  own.say({ quit: true })
  await until(() => w.tray.exitCode === 0, 'its end')
  assert.equal(fs.existsSync(w.file), false)
})

test('a window that has nothing to say is still there', { timeout: 30000 }, async (t) => {
  const w = await world(t)
  const own = await w.window({ words, now: now(0) })
  // A stranger gets 5 seconds for the word. Somebody who knows it has all the time.
  await sleep(6500)
  assert.equal(own.over(), false)
  own.say({ quit: true })
  await until(() => w.tray.exitCode === 0, 'its end')
})

test(
  'goes on without a window and lets go of a session that has ended',
  { timeout: 30000 },
  async (t) => {
    const w = await world(t)
    const first = await w.window({ words, now: now(1) })
    await sleep(200)
    // Nothing runs in this home, so its first look ends the watch.
    first.close()
    await sleep(1500)
    assert.equal(w.tray.exitCode, null)
    const next = await w.window({ words, now: now(0) })
    await sleep(200)
    assert.equal(next.over(), false)
  },
)

/** What a click does on Windows: a message to the hidden window of the icon. */
const click = (pid) => `
Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);'
$at = [IntPtr]::Zero
while (($at = [W.U]::FindWindowExW([IntPtr]::Zero, $at, "tray_icon_app", $null)) -ne [IntPtr]::Zero) {
  $own = 0; [void][W.U]::GetWindowThreadProcessId($at, [ref]$own)
  if ($own -eq ${pid}) { [W.U]::PostMessageW($at, 6002, [IntPtr]::Zero, [IntPtr]0x202) }
}`
test(
  'a click brings the window to the front, or opens a new one',
  { timeout: 60000, skip: !windows && 'clicks like this are only for Windows' },
  async (t) => {
    const w = await world(t)
    const press = () => {
      const args = ['-NoProfile', '-NonInteractive', '-Command', click(w.tray.pid)]
      assert.match(spawnSync('powershell', args, { encoding: 'utf8' }).stdout, /True/)
    }
    const first = await w.window({ words, now: now(0) })
    await sleep(300)
    press()
    await until(() => first.heard.length, 'the click')
    assert.deepEqual(first.heard, [{ show: null }])
    assert.equal(w.opened(), 0)

    first.close()
    await sleep(300)
    press()
    await until(w.opened, 'a window')
    // It takes a moment to open, and a second click must not make two of them.
    press()
    await sleep(500)
    assert.equal(w.opened(), 1)
    const next = await w.window({ words, now: now(0) })
    await until(() => next.heard.length, 'what the click was for')

    // The app has moved. The place that the last window named is the right one.
    next.say({ app: w.moved })
    next.close()
    await sleep(300)
    press()
    await until(() => fs.existsSync(w.moved + '.txt'), 'the window at the new place')
    assert.equal(w.opened(), 1)
  },
)

test('starts together with the computer, and only once', { timeout: 60000 }, async (t) => {
  const { base, at } = home(),
    { app, times } = standIn(at)
  const env = { ...process.env, FLEDGENT_HOME: base }
  const start = (how) => spawn(program, [how], { env, stdio: 'ignore' })
  // The user has not chosen it, so there is nothing that it could show.
  const none = start('--start')
  await until(() => none.exitCode === 0, 'the end of one without a choice')
  assert.equal(fs.existsSync(at('tray.json')), false)

  // A previous version saved this even if the user never enabled automatic startup.
  const old = { app, words, notify: true, login: false, mini: true }
  fs.writeFileSync(at('tray-start.json'), JSON.stringify(old))
  const disabled = start('--start')
  await until(() => disabled.exitCode === 0, 'the end with startup disabled')
  assert.equal(fs.existsSync(at('tray.json')), false)

  // Before the icon choice existed, login always started just the icon.
  fs.writeFileSync(at('tray-start.json'), JSON.stringify({ app, words, notify: true }))
  const tray = start('--start')
  t.after(async () => {
    tray.kill()
    await until(() => gone(tray), 'its end')
    remove(base)
  })
  await until(() => fs.existsSync(at('tray.json')), 'the icon')
  const place = fs.readFileSync(at('tray.json'), 'utf8')
  const second = start('--start')
  await until(() => second.exitCode === 0, 'the end of the second one')
  assert.equal(fs.readFileSync(at('tray.json'), 'utf8'), place)
  assert.equal(tray.exitCode, null)
  assert.equal(times(), 0)
  if (windows) {
    const args = ['-NoProfile', '-NonInteractive', '-Command', click(tray.pid)]
    assert.match(spawnSync('powershell', args, { encoding: 'utf8' }).stdout, /True/)
    await until(times, 'a window')
  }
  // The uninstaller does this.
  assert.equal(spawnSync(program, ['--end'], { env }).status, 0)
  await until(() => tray.exitCode === 0, 'its end')
  assert.equal(fs.existsSync(at('tray.json')), false)
})

test('the icon-only choice controls the window at login', { timeout: 30000 }, async (t) => {
  const w = await world(t)
  const file = path.join(path.dirname(w.file), 'tray-start.json')
  const kept = () => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'))
  const own = await w.window({ words, now: now(0), login: true, iconOnly: true })
  await until(kept, 'the choice')
  assert.deepEqual([kept().iconOnly, kept().login, kept().words], [true, true, words])
  // A window that knows nothing of the choice leaves it alone.
  own.say({ words, notify: false })
  await sleep(200)
  assert.equal(kept().iconOnly, true)
  own.say({ quit: true })
  await until(() => w.tray.exitCode === 0, 'its end')
  assert.equal(kept().iconOnly, true)

  const env = { ...process.env, FLEDGENT_HOME: path.dirname(w.file) }
  const icon = spawn(program, ['--start'], { env, stdio: 'ignore' })
  t.after(() => icon.kill())
  await until(() => fs.existsSync(w.file), 'the icon at login')
  const { port, key } = JSON.parse(fs.readFileSync(w.file, 'utf8'))
  const socket = net.connect(port, '127.0.0.1').on('error', () => {})
  socket.write(JSON.stringify({ key, iconOnly: false }) + '\n')
  await until(() => kept().iconOnly === false, 'the new login preference')
  socket.write(JSON.stringify({ quit: true }) + '\n')
  await until(() => icon.exitCode === 0, 'the end of the icon')
  assert.equal(w.opened(), 0)

  await visibleLogin(w, env)
})

/** The window decides for itself whether it needs an icon. Its stand-in never asks for one. */
async function visibleLogin(w, env) {
  const start = spawnSync(program, ['--start'], { env, timeout: 5000, stdio: 'ignore' })
  assert.equal(start.status, 0)
  await until(w.opened, 'the window at login')
  assert.equal(w.opened(), 1)
  assert.equal(fs.existsSync(w.file), false)
}

test('automatic startup works without a menu or a resident icon', { timeout: 30000 }, async (t) => {
  const w = await world(t)
  const base = path.dirname(w.file)
  const file = path.join(base, 'tray-start.json')
  const own = await w.window({ login: true, iconOnly: false })
  own.say({ quit: true })
  await until(() => w.tray.exitCode === 0, 'the end of the settings helper')
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(saved.login, true)
  assert.equal(saved.iconOnly, false)
  await visibleLogin(w, { ...process.env, FLEDGENT_HOME: base })
})

test('automatic startup can be turned off without a menu', { timeout: 30000 }, async (t) => {
  const w = await world(t)
  const file = path.join(path.dirname(w.file), 'tray-start.json')
  const own = await w.window({ login: true, iconOnly: false })
  await until(() => fs.existsSync(file), 'the sign-in choice')
  own.say({ login: false })
  await until(() => !fs.existsSync(file), 'disabling automatic startup')
})

for (const [platform, language, icon, startup, background] of [
  ['Windows', 'en', 'Show system tray icon', 'Launch at startup', 'Start in the background'],
  ['Mac', 'en', 'Show menu bar icon', 'Open at login', 'Start in the background'],
  [
    'Linux',
    'vi',
    'Hiện biểu tượng ở khay hệ thống',
    'Khởi động cùng hệ thống',
    'Khởi động ở chế độ nền',
  ],
  ['Mac', 'vi', 'Hiện biểu tượng trên thanh menu', 'Mở khi đăng nhập', 'Khởi động ở chế độ nền'],
]) {
  test(`startup stays available without the icon on ${platform} (${language})`, async () => {
    const page = await load(
      `
      import { renderToStaticMarkup } from 'react-dom/server.edge'
      import { firstTexts, I18nProvider } from './i18n/I18nProvider'
      import { TraySetting } from './features/tray/TraySetting'
      export { choose, startChoices } from './features/tray/store'
      export { firstTexts }
      export const events = calls
      export const draw = () => renderToStaticMarkup(<I18nProvider><TraySetting /></I18nProvider>)
    `,
      `
      const calls = [], testStorage = new Map(), navigator = {languages: ['${language}'], userAgent: '${platform}'}
      const window = {__TAURI_INTERNALS__: {invoke: async (name, args) => { calls.push([name, args]) }}}
      const document = {cookie:'', documentElement: {dataset:{}}}, location = {hash:'', search:''}
      const localStorage = {getItem: k => testStorage.get(k), setItem: (k,v) => testStorage.set(k,v)}
    `,
    )
    await page.firstTexts()
    page.choose('tray', false)
    const labels = () => [...page.draw().matchAll(/aria-label="([^"]+)"/g)].map((match) => match[1])
    assert.deepEqual(labels(), [icon, startup])
    page.choose('login', true)
    await sleep(0)
    assert.deepEqual(page.events.at(-2), ['tray_tell', { news: { login: true, iconOnly: false } }])
    assert.equal(page.events.at(-1)[0], 'tray_end')
    assert.deepEqual(labels(), [icon, startup])
    page.choose('tray', true)
    assert.ok(labels().includes(background))
    assert.deepEqual(page.startChoices(), { login: true, iconOnly: true })
    page.choose('tray', false)
    assert.deepEqual(page.startChoices(), { login: true, iconOnly: false })
    page.choose('login', false)
    await sleep(0)
    assert.equal(page.events.at(-1)[0], 'tray_end')
    assert.equal(page.startChoices().login, false)
  })
}

test('the icon knows each session like the page, in the language of the user', async () => {
  const { newsOf, createTranslator } = await load(
    [
      "export { newsOf } from './features/tray/model'",
      "export { createTranslator } from '@fledgent/i18n'",
    ].join('\n'),
  )
  const x = (id, state, more) => ({
    ...{ id, agent: 'a', client: 'claude', since: 1, title: 'Title ' + id },
    look: state && { state, tasks: [], past: [] },
    ...more,
  })
  const list = [
    x('1', 'waiting'),
    x('2', 'working'),
    x('3', 'idle'),
    x('4', 'working', { ended: { at: 2, code: 0 } }),
    x('5', 'waiting', { run: { op: 'drive' } }),
    x('6', 'idle', { ended: { at: 2, code: 1 }, title: 'Long '.repeat(99), agent: 'gone' }),
  ]
  const en = newsOf(list, [{ id: 'a', name: 'shop' }], createTranslator('en'))
  assert.deepEqual(
    en.now.sessions.map((s) => [s.id, s.mood, s.project]),
    [
      ['1', 'waiting', 'shop'],
      ['2', 'working', 'shop'],
      ['3', 'idle', 'shop'],
      ['6', 'failed', undefined],
    ],
  )
  assert.equal(en.now.sessions[0].name, 'Title 1')
  // A whole order can be the name, and the icon only shows its beginning.
  assert.equal(en.now.sessions[3].name.length, 120)
  assert.deepEqual(Object.keys(en.words.news), ['waiting', 'done', 'failed'])
  assert.deepEqual(en.words.working, ['1 session is working', '{count} sessions are working'])
  assert.equal(en.words.waiting, '{title} needs your answer')
  const vi = newsOf([], [], createTranslator('vi'))
  assert.deepEqual(vi.words.working, ['1 phiên đang làm việc', '{count} phiên đang làm việc'])
  assert.match(vi.words.waiting, /\{title\}/)
})

test('the tray opens the root chat and keeps independent member sessions separate', async () => {
  const { newsOf, createTranslator, chatTarget, chatEvent } = await load(
    [
      "export { newsOf } from './features/tray/model'",
      "export { createTranslator } from '@fledgent/i18n'",
      "export { chatTarget, chatEvent } from './features/terminals/chatNews'",
    ].join('\n'),
  )
  const agent = 'shop'
  const question = 'q-first'
  const chat = { agent, question, turn: 'q-follow', mood: 'waiting' }
  const member = { agent, member: 'lens', client: 'claude', since: 1, look: { state: 'waiting' } }
  const list = [
    { ...member, id: 'one', chat: question },
    { ...member, id: 'two', member: 'rivet', chat: question },
    { ...member, id: 'three' },
  ]
  const en = newsOf(list, [], createTranslator('en'), [chat, { ...chat, agent: 'elsewhere' }])
  const [solo, group, other] = en.now.sessions
  assert.equal(en.now.sessions.length, 3)
  assert.equal(solo.id, 'three')
  assert.equal(chatTarget(solo.id), undefined)
  assert.equal(group.name, 'Team chat')
  assert.deepEqual(chatTarget(group.id), { agent, question })
  assert.notEqual(group.id, other.id)
  const done = { ...chat, mood: 'idle' }
  assert.equal(chatEvent(undefined, done, true), undefined)
  assert.equal(chatEvent(chat, done, false), 'done')
  assert.equal(chatEvent(done, done, false), undefined)
  assert.equal(chatEvent(done, { ...done, turn: 'q-later' }, false), 'done')
})
