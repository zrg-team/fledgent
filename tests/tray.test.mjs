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
  waiting: '{title} needs you',
  working: ['1 session is working', '{count} sessions are working'],
}
const now = (working, running = working) => ({ waiting: [], working, running })

/** Code of the page, put together like the build does it. */
async function load(contents) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: 'apps/ui/src', loader: 'ts' },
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
/** The program with a home of its own, and a stand-in for the window that notes each start. */
async function world(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'fl-tray-test-')))
  const at = (name) => path.join(base, name),
    opened = at('opened.txt')
  const app = at(windows ? 'window.cmd' : 'window.sh')
  const text = windows ? `@echo x>>"${opened}"\r\n` : `#!/bin/sh\necho x >> "${opened}"\n`
  fs.writeFileSync(app, text, { mode: 0o755 })
  const moved = at(windows ? 'moved.cmd' : 'moved.sh')
  fs.writeFileSync(moved, text.replace(opened, moved + '.txt'), { mode: 0o755 })
  const env = { ...process.env, FLEDGENT_HOME: at('data'), CLAUDE_CONFIG_DIR: at('claude') }
  Object.assign(env, { CODEX_HOME: at('codex'), XDG_DATA_HOME: at('share') })
  const tray = spawn(program, [], { env, stdio: ['pipe', 'pipe', 'inherit'] }),
    file = at('tray.json')
  t.after(async () => {
    tray.kill()
    await until(() => tray.exitCode !== null || tray.signalCode !== null, 'its end')
    remove(base)
  })
  tray.stdin.write(JSON.stringify({ app, file }) + '\n')
  const said = await new Promise((done) => tray.stdout.once('data', (text) => done(String(text))))
  const place = JSON.parse(said)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), place)
  if (!windows) assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  return {
    ...{ tray, file, place, moved },
    opened: () =>
      fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n').length : 0,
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

test('the icon counts like the page, in the language of the user', async () => {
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
  ]
  const en = newsOf(list, 'Fledgent 2.0.0 is available', createTranslator('en'))
  assert.deepEqual(en.now, { waiting: [{ id: '1', name: 'Title 1' }], working: 1, running: 3 })
  assert.equal(en.update, 'Fledgent 2.0.0 is available')
  assert.deepEqual(en.words.working, ['1 session is working', '{count} sessions are working'])
  assert.equal(en.words.waiting, '{title} needs your answer')
  const vi = newsOf([], undefined, createTranslator('vi'))
  assert.deepEqual(vi.words.working, ['1 phiên đang làm việc', '{count} phiên đang làm việc'])
  assert.match(vi.words.waiting, /\{title\}/)
})
