// Is the memory fast with many projects? By default 100 projects with 60 notes each, and 10 members
// with 10 notes of their own: 16,000 notes.
//
//   npm run eval memory-speed
//   npm run eval memory-speed -- --members 100                       106,000 notes
//   npm run eval memory-speed -- --program <file> --app <file>       other programs than those in dist
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { appIn, built, home, memory } from '../home.mjs'
import { make, where } from './make.mjs'

const WORDS = 'release|map version|không dùng|grosse|zz none|user friend team|tieng viet|cache'.split(
  '|',
)
const middle = (times) => times.toSorted((a, b) => a - b)[times.length >> 1]
const ms = (time) => (time < 10 ? time.toFixed(1) : Math.round(time)) + ' ms'
function say(what, times) {
  const last = times.length > 1 ? `slowest ${ms(Math.max(...times))}` : ''
  console.log(`  ${what.padEnd(44)} ${ms(middle(times)).padStart(8)}   ${last}`)
}
/** Does it once for each of `list`, one after the other. */
async function time(what, list, act) {
  const times = []
  for (const x of list) {
    const from = performance.now()
    await act(x)
    times.push(performance.now() - from)
  }
  say(what, times)
}
/** How many MB a program has for itself, now and at most. */
function megabytes(pid) {
  if (process.platform === 'win32') {
    const ask = `$p = Get-Process -Id ${pid}; "$($p.PrivateMemorySize64) $($p.PeakPagedMemorySize64)"`
    const said = execFileSync('powershell.exe', ['-NoProfile', '-Command', ask], { encoding: 'utf8' })
    return said
      .trim()
      .split(' ')
      .map((bytes) => Math.round(bytes / 2 ** 20))
  }
  if (process.platform === 'linux') {
    const said = fs.readFileSync(`/proc/${pid}/status`, 'utf8')
    return ['VmRSS', 'VmHWM'].map((key) =>
      Math.round(new RegExp(`${key}:\\s*(\\d+)`).exec(said)[1] / 1024),
    )
  }
  const said = execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' })
  return [Math.round(said / 1024)]
}

const number = (value) => ({ type: 'string', default: String(value) })
const { values } = parseArgs({
  options: {
    ...{ projects: number(100), notes: number(60), members: number(10), own: number(10) },
    program: { type: 'string', default: built('memory') },
    app: { type: 'string', default: built('app') },
  },
})
const [projects, notes, members, own] = ['projects', 'notes', 'members', 'own'].map((k) => +values[k])
const h = home()
try {
  const { app } = appIn(h, values.app)
  const folders = Array.from({ length: projects }, (_, i) => h.dir('work', `p${i}`))
  const ids = []
  const left = [...folders.keys()]
  const add = async () => {
    for (let i; (i = left.shift()) !== undefined; ) {
      ids[i] = JSON.parse(await app(['init', '--name', `p${i}`, '--client', 'codex'], folders[i]))
      await app(['sync', 'memory', 'on'], folders[i])
    }
  }
  await Promise.all(Array.from({ length: 8 }, add))
  const count = await make(h.base, { roots: folders, ids, notes, members, own })
  console.log(`${count.toLocaleString('en')} notes in ${projects} projects\n`)

  // An agent starts a new program for each question.
  console.log('A command of an agent (freehand memory …)')
  const own4 = folders[4 % projects]
  await time('find, the first one of all', [WORDS[0]], (w) => app(['memory', 'find', w], folders[0]))
  await time('find, notes in the folder of Claude Code', WORDS, (w) =>
    app(['memory', 'find', w], folders[0]),
  )
  await time('find, notes in the folder of Fledgent', WORDS, (w) => app(['memory', 'find', w], own4))
  const all = await app(['memory'], own4)
  const names = [...all.matchAll(/^- (\S+)/gm)].slice(0, 9).map((m) => m[1])
  await time('read one note', names, (name) => app(['memory', name], own4))
  await time('list all notes', [1, 2, 3, 4, 5], () => app(['memory'], own4))

  // The page and the start of a session ask a program that stays open.
  console.log('\nThe program that stays open')
  const { pid, ask, end } = memory(values.program, where(h, folders, ids))
  let first
  await time('first answer', [1], async () => (first = await ask('home')))
  const places = ids.filter((_, i) => i % 9 === 0)
  let every
  await time('all memories of all projects', [1], async () => (every = await ask('place')))
  await time('one project', places, (id) => ask('place', { id }))
  await time('find in all projects', WORDS, (text) => ask('find', { text, count: 200 }))
  await time('find in one project', WORDS, (text) => ask('find', { text, count: 200, place: ids[0] }))
  await time('find for a session', WORDS, (text) => ask('search', { place: ids[4], text, count: 12 }))
  await time('start of a session', places, (place) =>
    ask('known', { place, client: 'codex', room: 4800 }),
  )
  await time('open one memory', every.list.slice(0, 40), ({ id }) => ask('read', { id }))
  // The page asks this all the time. An answer counts for a moment, so it waits for the next one.
  const times = []
  for (let i = 0; i < 3; i++) {
    await sleep(1600)
    const from = performance.now()
    await ask('home', { rev: first.rev })
    times.push(performance.now() - from)
  }
  say('anything new?', times)
  const [now, most] = megabytes(pid)
  console.log(`  memory of the program: ${now} MB${most ? `, at most ${most} MB` : ''}`)
  await end()
} finally {
  h.end()
}
