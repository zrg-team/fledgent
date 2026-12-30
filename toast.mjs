import { spawn, spawnSync, execFileSync } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
const run = (f, ...a) => { const x = spawnSync(f, a, { encoding: 'utf8', timeout: 20000 }); return (x.stdout + x.stderr).trim() }
let n = 0, last
const shot = (name) => { last = `seen/${++n}-${name}.png`; run('screencapture', '-x', last); console.log('shot', n, name) }
const click = (...words) => console.log(run('work/click', last, ...words).split('\n').filter((x) => !x.startsWith('IOS')).join(' ').slice(0, 600))
const file = path.resolve('work/tray.json')
const tray = spawn('/Applications/Host.app/Contents/Resources/runtime/fledgent-tray', [], { stdio: ['pipe', 'pipe', 'inherit'] })
tray.on('exit', (code, signal) => console.log('the icon ended', code, signal))
tray.stdin.write(JSON.stringify({ app: '/usr/bin/true', file }) + '\n')
const place = JSON.parse(await new Promise((r) => tray.stdout.once('data', (x) => r(String(x)))))
const socket = net.connect(place.port, '127.0.0.1')
socket.on('data', (x) => console.log('HEARD', String(x).trim()))
const say = (x) => socket.write(JSON.stringify(x) + '\n')
const one = (mood, id = 'a', name = 'Add a column') => ({ sessions: [{ id, name, project: 'shop', mood }] })
const words = { open: 'Open Fledgent', quit: 'Quit', waiting: '{title} needs your answer', working: ['1 session is working', '{count} sessions are working'], news: { waiting: 'Needs your answer', done: 'Has finished', failed: 'Closed with an error' } }
say({ key: place.key, words, now: one('working'), seen: true, notify: true })
await sleep(2500)
const use = () => console.log('use', run('ps', '-o', 'rss=,time=,comm=', '-p', String(tray.pid)))
use(); shot('icon')
shot('question')
use()
/** What the notifications on the screen consist of, and a click on one of their parts. */
const tree = () => console.log('PARTS', run('osascript', '-e', 'tell application "System Events" to tell process "NotificationCenter" to get entire contents of windows').slice(0, 1500))
/** Lists what each part can do, and does what fits. */
const press = (what) => console.log('PRESS', what, run('osascript', '-e', `tell application "System Events" to tell process "NotificationCenter"
  set said to ""
  repeat with x in (entire contents of window 1)
    try
      repeat with a in actions of x
        set said to said & (role of x) & "|" & (name of a) & "|" & (description of a) & linefeed
        if (description of a) is "${what}" or (name of a) contains "Name:${what}" or ("${what}" is "AXPress" and (subrole of x) contains "Notification" and (name of a) is "AXPress") then
          perform a
          return said & "DID " & (name of a)
        end if
      end repeat
    end try
  end repeat
  return said & "nothing"
end tell`).slice(0, 1500))
// The banner shows its buttons when the pointer is over it.
click('may include', '0'); await sleep(1200); shot('pointer')
click('ntions'); click('Options'); await sleep(1500); shot('options')
click('=Allow'); await sleep(2500); shot('allowed')
say({ seen: false }); await sleep(300)
say({ now: one('waiting') })
await sleep(4000); shot('notification')
click('Needs your answer'); await sleep(2500); shot('clicked')
use()
console.log(run('launchctl', 'print', `gui/${process.getuid()}`).split('\n').filter((x) => /fledgent/i.test(x)).join('\n'))
say({ quit: true }); await sleep(1500)
process.exit()
