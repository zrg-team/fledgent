import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
const run = (f, ...a) => { const x = spawnSync(f, a, { encoding: 'utf8', timeout: 20000 }); return (x.stdout + x.stderr).trim() }
const words = { open: 'Open Fledgent', quit: 'Quit', waiting: '{title}', working: ['1', '{count}'], news: { waiting: 'Needs your answer', done: 'Has finished', failed: 'Error' } }
const ls = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
let n = 0
/** A copy of the bundle with a name of its own, because macOS remembers what it has answered. */
function copy(dir, name) {
  fs.mkdirSync(dir, { recursive: true })
  const to = dir + '/Fledgent.app', id = 'app.fledgent.look.' + name
  fs.rmSync(to, { recursive: true, force: true })
  run('ditto', 'runtime/Fledgent.app', to)
  run('plutil', '-replace', 'CFBundleIdentifier', '-string', id, to + '/Contents/Info.plist')
  run('codesign', '--force', '--sign', '-', to)
  return to
}
async function way(name, start) {
  console.log('\n### ' + name)
  const file = path.resolve('work/' + name + '.json'), log = path.resolve('work/' + name + '.log')
  fs.rmSync(file, { force: true })
  fs.writeFileSync(log, '')
  start(file, log)
  for (let i = 0; i < 50 && !fs.existsSync(file); i++) await sleep(100)
  if (!fs.existsSync(file)) return console.log('did not start', fs.readFileSync(log, 'utf8'))
  const place = JSON.parse(fs.readFileSync(file, 'utf8'))
  const socket = net.connect(place.port, '127.0.0.1')
  socket.on('data', (x) => console.log('HEARD', String(x).trim())).on('error', () => {})
  const say = (x) => socket.write(JSON.stringify(x) + '\n')
  const one = (mood) => ({ sessions: [{ id: name, name: 'Way ' + name, mood }] })
  say({ key: place.key, words, now: one('working'), seen: false, notify: true })
  await sleep(700)
  say({ now: one('waiting') })
  await sleep(5500)
  run('screencapture', '-x', 'seen/way-' + ++n + '-' + name + '.png')
  console.log(fs.readFileSync(log, 'utf8').trim())
  say({ quit: true })
  await sleep(500)
}
const direct = (program) => (file, log) => {
  const out = fs.openSync(log, 'a')
  const x = spawn(program, [], { stdio: ['pipe', 'ignore', out], detached: true })
  x.stdin.write(JSON.stringify({ app: '/usr/bin/true', file }) + '\n')
}
const inside = '/Contents/MacOS/fledgent-tray'
await way('plain', direct(path.resolve(copy('work/plain', 'plain')) + inside))
const known = path.resolve(copy('work/known', 'known'))
run(ls, '-f', known)
await way('known', direct(known + inside))
await way('apps', direct(copy('/Applications/Look', 'apps') + inside))
const opened = path.resolve(copy('work/opened', 'opened'))
await way('opened', (file, log) => {
  fs.writeFileSync('work/in.txt', JSON.stringify({ app: '/usr/bin/true', file }) + '\n')
  console.log(run('open', '-n', '-i', path.resolve('work/in.txt'), '--stderr', log, opened))
})
const both = copy('/Applications/Look2', 'both')
run(ls, '-f', both)
await way('both', direct(both + inside))
console.log(run('log', 'show', '--last', '1m', '--style', 'compact', '--predicate', 'process == "usernoted" OR process == "NotificationCenter" OR subsystem == "com.apple.UserNotifications"').split('\n').filter((x) => /fledgent/i.test(x)).slice(-40).map((x) => x.slice(0, 330)).join('\n'))
process.exit()
