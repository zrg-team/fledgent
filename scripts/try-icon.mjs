// Looks at the icon beside the clock together with the real window, after `try-update.mjs` has installed
// the app. The window ends, the icon stays, and a click brings the window back.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { startSession } from '../tests/session.mjs'

const windows = process.platform === 'win32',
  mac = process.platform === 'darwin'
const run = (file, args, env = process.env) => {
  const { stdout, stderr } = spawnSync(file, args, { encoding: 'utf8', env, timeout: 60_000 })
  return (stdout + stderr).trim()
}
const shell = (text) => run('powershell', ['-NoProfile', '-NonInteractive', '-Command', text])

/** The numbers of the programs with this name. */
function programs(name) {
  const said = windows
    ? shell(`(Get-Process ${name} -ErrorAction SilentlyContinue).Id`)
    : run('pgrep', ['-x', name])
  return said.match(/^\d+$/gm)?.map(Number) ?? []
}
/** What the icon needs, in the words of the system. */
const use = (id) =>
  windows
    ? shell(
        `$p = Get-Process -Id ${id}; '{0:n1} MB own, {1:n1} MB in RAM, {2:n2} s processor' -f ($p.PrivateMemorySize64/1MB), ($p.WorkingSet64/1MB), $p.CPU`,
      )
    : run('ps', ['-o', 'rss=,time=', '-p', id]).replace(
        /^\s*(\d+)/,
        (_, kb) => `${(kb / 1024).toFixed(1)} MB in RAM,`,
      )

/** On Linux everything belongs to the screen and the bus of the window. */
function around(id) {
  if (windows || mac) return process.env
  const own = fs.readFileSync(`/proc/${id}/environ`, 'utf8').split('\0')
  return Object.fromEntries(
    own.filter(Boolean).map((x) => [x.split('=', 1)[0], x.slice(x.indexOf('=') + 1)]),
  )
}
/** Asks the icon like a panel does. */
function panel(env, id, place, method, ...args) {
  const to = ['call', '--session', '--dest', `org.kde.StatusNotifierItem-${id}-1`]
  // Without the two dashes it takes -1 for an option.
  return run('gdbus', [...to, '--object-path', place, '--method', method, '--', ...args], env)
}
/** What a click does on Windows: a message to the hidden window of the icon. The other one is its notification. */
const press = (id, on = '0x202') => `
Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);'
$at = [IntPtr]::Zero
while (($at = [W.U]::FindWindowExW([IntPtr]::Zero, $at, "tray_icon_app", $null)) -ne [IntPtr]::Zero) {
  $own = 0; [void][W.U]::GetWindowThreadProcessId($at, [ref]$own)
  if ($own -eq ${id}) { [W.U]::PostMessageW($at, 6002, [IntPtr]::Zero, [IntPtr]${on}) }
}`
/** Opens the menu on a Mac, and selects a line of it. */
const choose = (id, line) =>
  run('osascript', [
    '-e',
    `tell application "System Events" to tell (first process whose unix id is ${id})
      click menu bar item 1 of menu bar 1
      delay 1
      click menu item "${line}" of menu 1 of menu bar item 1 of menu bar 1
    end tell`,
  ])
/** Whether it is really in the menu bar. A program can run without a picture. */
const onBar = (id) =>
  Number(
    run('osascript', [
      '-e',
      `tell application "System Events" to count menu bar items of menu bar 1 of (first process whose unix id is ${id})`,
    ]),
  ) > 0
/** Whether the character is to be seen at the top of a picture of the screen. The system can keep an icon
 * away without telling its program, so only this is sure. */
export function seenIn(file) {
  const plain = file.replace(/png$/, 'bmp')
  if (mac) run('sips', ['-s', 'format', 'bmp', file, '--out', plain])
  const map = fs.readFileSync(plain),
    [begin, width, height] = [10, 18, 22].map((at) => map.readInt32LE(at)),
    size = map.readUInt16LE(28) / 8,
    line = Math.ceil((width * size) / 4) * 4
  let found = 0
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < width; x++) {
      const at = begin + (height > 0 ? height - 1 - y : y) * line + x * size
      const [blue, green, red] = map.subarray(at, at + 3)
      if (green > 220 && red > 170 && red < 245 && blue < 150) found++
    }
  return found > 20
}
/** A newer window brings its own icon. Tells when which one was there. */
async function followBar(log, seconds) {
  const began = Date.now()
  let last
  while (Date.now() - began < seconds * 1000) {
    const all = programs('fledgent-tray').map((id) => `${id} ${onBar(id) ? 'shown' : 'not shown'}`)
    const now = all.join(', ') || 'no icon'
    if (now !== last) log(`${((Date.now() - began) / 1000).toFixed(1)} s after the click:`, now)
    last = now
    await sleep(100)
  }
}
function picture(file, env) {
  if (mac) run('screencapture', ['-x', file])
  else if (!windows) run('import', ['-window', 'root', file], env)
  else
    shell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$all = [Windows.Forms.SystemInformation]::VirtualScreen
$map = New-Object Drawing.Bitmap $all.Width, $all.Height
[Drawing.Graphics]::FromImage($map).CopyFromScreen($all.Location, [Drawing.Point]::Empty, $all.Size)
$map.Save('${path.resolve(file)}')`)
}

/** Tells the icon how the sessions are doing, like a window does, and hears what it wants. */
function pretend({ port, key }) {
  const heard = [],
    socket = net.connect(port, '127.0.0.1')
  socket.on('error', () => {}).on('data', (text) => heard.push(String(text).trim()))
  const say = (what) => socket.write(JSON.stringify(what) + '\n')
  say({ key, seen: false, notify: true })
  return { heard, say, close: () => socket.end() }
}
async function tryNotification({ out, check, log, until }, place, id, env) {
  const window = pretend(place)
  const one = (mood) => ({ sessions: [{ id: 'trial', name: 'Add a column', project: 'shop', mood }] })
  if (!windows && !mac) {
    listen(`${out}/notes.txt`, env)
    spawn('dunst', [], { env, detached: true, stdio: 'ignore' }).unref()
    await sleep(1000)
  }
  window.say({ now: one('working') })
  await sleep(500)
  window.say({ now: one('idle') })
  await sleep(6000)
  picture(`${out}/icon-3-notification.png`, env)
  // A Mac first asks the user whether it may show any, and only the picture tells.
  if (!mac) {
    const said = clickNote(id, env)
    await until('the click', () => window.heard.length, 10).catch(() => log('No click came.', said))
    check('a click on the notification leads to the session', window.heard[0] === '{"show":"trial"}')
  }
  log('With a notification:', use(id))
  return window
}
const clickNote = (id, env) => (windows ? shell(press(id, '0x405')) : run('dunstctl', ['action'], env))
/** Writes down what goes to the program that shows notifications on Linux. */
export function listen(file, env) {
  const what = "interface='org.freedesktop.Notifications',member='Notify'"
  const stdio = ['ignore', fs.openSync(file, 'w'), 'ignore']
  spawn('dbus-monitor', ['--session', what], { env, detached: true, stdio }).unref()
}
/** The title and the text of the last one. The name of the app and its picture come first. */
export function lastNote(file) {
  const last = fs.readFileSync(file, 'utf8').split('member=Notify').at(-1)
  return [...last.matchAll(/^ {3}string "(.*)"$/gm)]
    .slice(2, 4)
    .map((x) => x[1])
    .join(': ')
}
/** A real session asks something after the last window has closed, so only the icon can notice it. */
async function trySession({ out, check, log }, session, window, id, env) {
  window.close()
  // Its first look sees that the session works.
  await sleep(8000)
  session.be('waiting')
  // It looks every five seconds, and then waits a moment.
  await sleep(12_000)
  picture(`${out}/icon-4-session.png`, env)
  if (!windows && !mac) {
    run('dunstctl', ['close-all'], env)
    const said = lastNote(`${out}/notes.txt`)
    check(
      'without a window it says what a session needs',
      said === 'Add a column: Needs your answer',
      said,
    )
  }
  log('While a session runs:', use(id))
}
/** The same session finishes after the icon has started with the computer. The click opens the window.
 * That one is newer than the icon here and brings its own, so its picture does not show the session. */
async function tryFinished({ out, check, log, until }, session, id, env) {
  // Its first look has to see that the session works.
  await sleep(6000)
  session.be('idle')
  await sleep(12_000)
  picture(`${out}/icon-6-finished.png`, env)
  if (mac) return
  const said = clickNote(id, env)
  const window = await until('the window', () => programs('fledgent').length, 20).catch(() => 0)
  check('a click on what has finished opens the window', window === 1, said)
  await sleep(10_000)
  picture(`${out}/icon-7-its-session.png`, env)
  if (!windows) {
    const said = lastNote(`${out}/notes.txt`)
    check('it says that the session has finished', said === 'Add a column: Has finished', said)
  }
  await closeWindow(until)
}
/** The way that a person closes it, where the system has one. */
async function closeWindow(until) {
  if (windows) run('taskkill', ['/IM', 'fledgent.exe'])
  else run('pkill', ['-TERM', '-x', 'fledgent'])
  await until('the end of the window', () => !programs('fledgent').length)
}

const list = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const agent = path.join(os.homedir(), 'Library/LaunchAgents/app.fledgent.desktop.tray.plist')
const entry = path.join(os.homedir(), '.config/autostart/fledgent.desktop')
/** What the system starts together with the computer. */
export const atLogin = () => {
  if (windows) return shell(`(Get-ItemProperty '${list}').Fledgent`)
  const file = mac ? agent : entry
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
}
/** Turns it on, ends the icon and starts it like the system does. Returns the number of the new one. */
async function tryLogin({ out, check, until }, file, env) {
  const window = pretend(JSON.parse(fs.readFileSync(file, 'utf8')))
  check('nothing starts with the computer by itself', !atLogin())
  window.say({ login: true, iconOnly: true })
  const what = await until('the entry of the system', atLogin, 15)
  window.say({ quit: true })
  await until('the end of the icon', () => !programs('fledgent-tray').length)
  if (windows) spawn(what, { shell: true, detached: true, stdio: 'ignore' }).unref()
  else if (mac) run('launchctl', ['bootstrap', `gui/${os.userInfo().uid}`, agent])
  // The icon keeps what it gets from here, so nobody can wait for the end of its output.
  else spawn('gio', ['launch', entry], { env, detached: true, stdio: 'ignore' }).unref()
  await until('the icon', () => fs.existsSync(file) && programs('fledgent-tray').length)
  await sleep(4000)
  const [id, ...more] = programs('fledgent-tray')
  check('it starts together with the computer', id && !more.length, what.split('\n')[0])
  check('and only the icon, without a window', !programs('fledgent').length, use(id))
  picture(`${out}/icon-5-login.png`, env)
  if (mac) check('and it is to be seen', seenIn(`${out}/icon-5-login.png`))
  return id
}

/** `dir` has the programs of the app. */
export async function tryIcon({ out, check, log, until }, dir) {
  const file = path.join(os.homedir(), '.fledgent/tray.json')
  await until('the icon', () => fs.existsSync(file))
  // The new window may still be about to replace the icon of the old one.
  await sleep(3000)
  let place = JSON.parse(fs.readFileSync(file, 'utf8'))
  let [id, ...more] = programs('fledgent-tray')
  check('there is one icon after the update', id && !more.length, `version ${place.version}`)
  const env = around(id)
  if (!windows && !mac) {
    // A desktop with a panel, so that somebody can see the icon.
    spawn('xfce4-panel', [], { env, detached: true, stdio: 'ignore' }).unref()
    await sleep(6000)
    log(panel(env, id, '/MenuBar', 'com.canonical.dbusmenu.GetLayout', '0', '-1', '[]'))
  }
  picture(`${out}/icon-1-window.png`, env)
  if (mac) check('the icon is to be seen', seenIn(`${out}/icon-1-window.png`))

  await closeWindow(until)
  await sleep(windows ? 3000 : 1000)
  check('the icon stays without the window', programs('fledgent-tray')[0] === id, use(id))
  const browsers = windows ? programs('msedgewebview2') : programs('WebKitWebProces')
  log(
    `${browsers.length} programs of the browser are left, and ${programs('fledgent-app').length} of fledgent-app`,
  )
  await sleep(15_000)
  log('15 seconds later:', use(id))
  picture(`${out}/icon-2-alone.png`, env)
  if (mac) check('and also without the window', seenIn(`${out}/icon-2-alone.png`))

  const window = await tryNotification({ out, check, log, until }, place, id, env)
  const session = await startSession(dir)
  await trySession({ out, check, log }, session, window, id, env)
  session.be('busy')
  id = await tryLogin({ out, check, until }, file, env)
  await tryFinished({ out, check, log, until }, session, id, env)
  await session.close()
  ;[id] = programs('fledgent-tray')

  let said
  if (windows) said = shell(press(id))
  else if (mac) said = choose(id, 'Open Fledgent')
  else said = panel(env, id, '/StatusNotifierItem', 'org.kde.StatusNotifierItem.Activate', '0', '0')
  // Some Macs do not let a script click. Then the picture has to be enough.
  const barred = mac && /assistive|not allowed|-25211|-1719/i.test(said)
  if (barred) log('This Mac does not let a script click:', said)
  else {
    const back = await until('the window', () => programs('fledgent').length).catch(() => 0)
    check('a click opens one window', back === 1, said.replace(/\s+/g, ' '))
    if (mac) await followBar(log, 20)
    else await sleep(8000)
    picture(`${out}/icon-8-again.png`, env)
    if (mac)
      check('the icon is in the menu bar', onBar(programs('fledgent-tray')[0]))
      // The windows of this trial have a higher number than the icon, so each of them brings a new one.
    ;[id, ...more] = programs('fledgent-tray')
    check('there is still one icon', id && !more.length)
    check('it still starts with the computer', !!atLogin())
    place = JSON.parse(fs.readFileSync(file, 'utf8'))
  }

  if (windows || mac) {
    const last = net.connect(place.port, '127.0.0.1')
    last.on('error', () => {}).write(JSON.stringify({ key: place.key, quit: true }) + '\n')
  } else {
    const menu = panel(env, id, '/MenuBar', 'com.canonical.dbusmenu.GetLayout', '0', '-1', '[]')
    const quit = menu.match(/\((\d+), \{[^}]*'label': <'Quit'>/)?.[1]
    panel(env, id, '/MenuBar', 'com.canonical.dbusmenu.Event', quit, 'clicked', "<''>", '0')
    await until('the end of the window', () => !programs('fledgent').length).catch((e) => log(e.message))
    check('Quit closes the window too', !programs('fledgent').length, `line ${quit}`)
  }
  await until('the end of the icon', () => !programs('fledgent-tray').length, 10).catch((e) =>
    log(e.message),
  )
  check('Quit ends the icon', !programs('fledgent-tray').length && !fs.existsSync(file))
  if (mac) await tryClick({ out, check, until }, file)
  await tryManualOpen({ out, check, until }, file, dir, env)
}
/** A manual launch with the login preference enabled must show the window on the first try. */
async function tryManualOpen({ out, check, until }, file, dir, env) {
  const kept = path.join(path.dirname(file), 'tray-start.json')
  const app = mac ? 'open' : windows ? path.join(dir, '../fledgent.exe') : '/usr/bin/fledgent'
  const start = () =>
    spawn(app, mac ? ['/Applications/Fledgent.app'] : [], {
      ...{ env, detached: true, stdio: 'ignore' },
    }).unref()
  const tell = (what) => pretend(JSON.parse(fs.readFileSync(file, 'utf8'))).say(what)
  if (programs('fledgent').length) await closeWindow(until)
  start()
  await until('the window', () => fs.existsSync(file) && programs('fledgent').length)
  await sleep(6000)
  tell({ login: true, iconOnly: true })
  await until('the choice', () => fs.existsSync(kept) && JSON.parse(fs.readFileSync(kept)).iconOnly)
  await closeWindow(until)
  tell({ quit: true })
  await until('the end of the icon', () => !programs('fledgent-tray').length)

  // Upgrades can still have the old preference that used to swallow the first manual launch.
  const choice = JSON.parse(fs.readFileSync(kept, 'utf8'))
  fs.writeFileSync(kept, JSON.stringify({ ...choice, mini: true }))
  start()
  await until('the icon', () => fs.existsSync(file) && programs('fledgent-tray').length)
  await sleep(5000)
  picture(`${out}/icon-10-manual.png`, env)
  check('the first manual launch opens one window', programs('fledgent').length === 1)
  check('there is one icon beside it', programs('fledgent-tray').length === 1)
  if (mac) check('the icon is visible', seenIn(`${out}/icon-10-manual.png`))
  tell({ login: false })
  await until('automatic startup to be off', () => !fs.existsSync(kept))
  tell({ quit: true })
  await closeWindow(until)
  await until('the end of the icon', () => !programs('fledgent-tray').length, 10)
}
/** A Mac treats an app that somebody opens with a click in another way than one that a script starts. */
async function tryClick({ out, check, until }, file) {
  run('pkill', ['-TERM', '-x', 'fledgent'])
  await until('the end of the window', () => !programs('fledgent').length)
  run('open', ['/Applications/Fledgent.app'])
  await until('the icon', () => fs.existsSync(file) && programs('fledgent-tray').length)
  await sleep(4000)
  picture(`${out}/icon-9-click.png`)
  check('the icon is to be seen after a click on the app', seenIn(`${out}/icon-9-click.png`))
  const { port, key } = JSON.parse(fs.readFileSync(file, 'utf8'))
  pretend({ port, key }).say({ quit: true })
  await until('the end of the icon', () => !programs('fledgent-tray').length, 10)
}
