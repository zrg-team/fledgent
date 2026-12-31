// Do two versions of the memory program do the same? Both get the same questions and the same changes,
// each in a fresh copy of the same made-up memories. Then every answer and every file is compared.
//
//   npm run eval memory-same -- --old <file>                       against the program in dist
//   npm run eval memory-same -- --old <file> --skip find,search    without what is meant to be different
//   npm run eval memory-same -- --old <file> --without near        without a field that is new
//   npm run eval memory-same -- --old <file> --members 0           without notes of members
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { built, home, memory } from '../home.mjs'
import { make, where } from '../memory-speed/make.mjs'

const CLIENTS = ['claude', 'codex', 'opencode'],
  KINDS = ['user', 'feedback', 'project', 'reference']
const QUESTIONS =
  'release|map version|không dùng|grosse|index store|x|zz none|the page|see deploy|own-3|tieng viet|release deploy config'

/** The same choices for the same number. */
function dice(seed) {
  let s = seed * 7919 + 13
  const next = () => {
    s = (s * 1103515245 + 12345) % 2 ** 31
    return s / 2 ** 31
  }
  const of = (list) => list[Math.floor(next() * list.length)]
  /** `count` different ones of a list. */
  const some = (list, count) => {
    const left = [...list]
    return Array.from({ length: Math.min(count, left.length) }, () =>
      left.splice(Math.floor(next() * left.length), 1),
    ).flat()
  }
  return { next, of, some }
}

/**
 * Takes out what is different in each run: the time of now, and the names that are made of it. All that
 * is left has to be the same with both programs.
 */
function cleaner(start) {
  const names = new Map()
  const isNow = (time) => time > start - 60000
  const text = (t) => {
    for (const [own, name] of names) t = t.replaceAll(own, name)
    return t
      .replace(/20\d\d-\d\d-\d\dT\d\d-\d\d-\d\d/g, 'NOW')
      .replace(/20\d\d-\d\d-\d\d[T ]\d\d:\d\d(:\d\d)?(\.\d+)?(Z|\+[\d:]+)?/g, (m) =>
        isNow(Date.parse(m)) ? 'NOW' : m,
      )
      .replace(/\b1[78]\d{11}\b/g, (m) => (isNow(+m) ? 'NOW' : m))
  }
  const clean = (x) => {
    if (typeof x === 'string') return text(x)
    if (typeof x === 'number') return isNow(x) && x < start + 1e9 ? 'NOW' : x
    if (Array.isArray(x)) return x.map(clean)
    if (!x) return x
    return Object.fromEntries(
      Object.entries(x)
        // The first two are made of a text with the time in it.
        .filter(([key]) => !['rev', 'after', ...values.without.split(',')].includes(key))
        .map(([key, value]) => [key, clean(value)]),
    )
  }
  const name = (own, as) => own && !names.has(own) && names.set(own, `${as}${names.size}`)
  return { clean, name }
}

/** Asks and changes with one program. Resolves with everything that it said and left behind. */
async function play(program, h, ids, roots, seed) {
  const d = dice(seed),
    at = where(h, roots, ids)
  const said = []
  const { clean, name } = cleaner(Date.now())
  const { ask, end } = memory(program, at)
  /** A question whose answer is compared. One that is refused has to be refused by both. */
  const note = async (op, more = {}) => {
    const answer = await ask(op, more).catch((e) => ({ refused: e.message }))
    if (op === 'place') answer.gone?.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
    said.push({ op, more: clean(more), answer: clean(answer) })
    return answer
  }
  const tokens = []
  const change = async (op, more) => {
    const done = (await ask(op, more).catch((e) => ({ refused: e.message }))) ?? {}
    // Fledgent keeps itself what a client has no place for, so the next question has it.
    const gone = new Set((done.untell ?? []).map(([, id]) => id))
    for (const told of done.tell ?? []) {
      name(told.id, 'told')
      gone.add(told.id)
    }
    at.told = [...at.told.filter((t) => !gone.has(t.id)), ...(done.tell ?? [])]
    if (done.token) {
      name(done.token, 'token')
      tokens.push(done.token)
    }
    said.push({ op, more: clean(more), answer: clean(done) })
    return done
  }
  const questions = async () => {
    await note('home')
    const { list, files } = await note('place')
    for (const id of ids) await note('place', { id })
    for (const text of QUESTIONS.split('|')) {
      await note('find', { text, count: 200 })
      await note('search', { place: ids[4], text, count: 12 })
    }
    for (const client of CLIENTS) await note('known', { place: ids[3], client, room: 4800 })
    for (const { id } of [...d.some(list, 20), ...files, { id: 'nothing' }]) await note('read', { id })
    for (const name of ['own-0', 'release-3', 'nothing']) await note('note', { place: ids[9], name })
    return list
  }

  const cards = (await questions()).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  for (let i = 0; i < 14; i++) {
    const by = i % 3 ? {} : { by: 'codex', session: 's-9' }
    const text = `Brand new number ${i}. Use pnpm — không dùng npm.`
    const place = d.of(['all', ...ids])
    const clients = d.some(CLIENTS, 1 + (i % 3))
    await change('save', {
      place,
      kind: d.of(KINDS),
      title: i % 2 ? `New ${i}` : null,
      text,
      clients,
      ...by,
    })
  }
  for (const { id, place, kind, title } of d.some(cards, 40)) {
    const { seen, text } = await ask('read', { id })
    const more = { place, kind, title, text: text + '\nAnd one more line.', clients: CLIENTS }
    if (d.next() < 0.5) await change('save', { id, seen: d.next() < 0.9 ? seen : 'old', ...more })
    else await change('remove', { id, seen })
  }
  for (const token of d.some(tokens, tokens.length >> 1)) await change('restore', { token })
  for (const place of ids.slice(0, 4)) await change('adopt', { place })
  for (const { id, changes } of (await note('tidy')).places)
    for (const c of changes.slice(0, 6))
      if (d.next() < 0.85)
        await change('apply', { place: id, change: c.id, right: c.kind === 'conflict' ? 0 : null })
      else await change('leave', { place: id, change: c.id })
  await questions()
  await note('look')
  await end()

  const files = {}
  for (const entry of fs.readdirSync(h.base, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name)
    const own = path.relative(h.base, file).replaceAll('\\', '/')
    // Copies of texts are made again whenever they are missing.
    if (!entry.isFile() || own.endsWith('.db') || own.startsWith('copy/')) continue
    const text = fs.readFileSync(file, 'utf8')
    // The order of the keys says nothing.
    files[clean(own)] = own.endsWith('.json') ? clean(JSON.parse(text)) : clean(text)
  }
  return { said, files }
}
/** The first place where two answers are different. */
function difference(a, b, at = '') {
  const both = a && b && typeof a === 'object' && typeof b === 'object'
  if (both)
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (!isDeepStrictEqual(a[key], b[key])) return difference(a[key], b[key], `${at}.${key}`)
  // Of two long texts, only the part where they begin to be different.
  let from = 0
  if (typeof a === 'string' && typeof b === 'string') while (a[from] === b[from]) from++
  const short = (x) => String(JSON.stringify(from ? x.slice(Math.max(0, from - 40)) : x)).slice(0, 160)
  return `${at}: ${short(a)} | ${short(b)}`
}

const { values } = parseArgs({
  options: {
    old: { type: 'string' },
    new: { type: 'string', default: built('memory') },
    skip: { type: 'string', default: '' },
    without: { type: 'string', default: '' },
    members: { type: 'string', default: '3' },
    seed: { type: 'string', default: '1' },
  },
})
if (!values.old) throw new Error('Say which program to compare with: --old <file>')
const h = home()
try {
  const ids = Array.from({ length: 10 }, (_, i) => `p${i}`)
  const roots = ids.map((id) => h.dir('work', id))
  const parts = ['home', 'state', 'work']
  await make(h.base, { roots, ids, notes: 40, members: +values.members, own: 4 })
  h.dir('home/.config/opencode')
  const copy = (from, to) => {
    for (const part of parts) {
      fs.rmSync(path.join(h.base, to, part), { recursive: true, force: true })
      const how = { recursive: true, preserveTimestamps: true }
      fs.cpSync(path.join(h.base, from, part), path.join(h.base, to, part), how)
    }
  }
  copy('.', 'copy')
  const a = await play(path.resolve(values.old), h, ids, roots, +values.seed)
  copy('copy', '.')
  const b = await play(path.resolve(values.new), h, ids, roots, +values.seed)
  const skip = values.skip.split(',')
  const other = a.said.flatMap((x, i) => (isDeepStrictEqual(x, b.said[i]) ? [] : [[x, b.said[i]]]))
  const meant = other.filter(([x]) => skip.includes(x.op))
  const wrong = other.filter(([x]) => !skip.includes(x.op))
  for (const [x, y] of wrong.slice(0, 5)) console.log(`Different: ${x.op} ${difference(x, y)}`)
  const names = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])]
  const files = names.filter((name) => !isDeepStrictEqual(a.files[name], b.files[name]))
  for (const name of files.slice(0, 5))
    console.log(`Different file: ${name}${difference(a.files[name], b.files[name])}`)
  const refused = a.said.filter((x) => x.answer?.refused).length
  console.log(
    `${a.said.length} answers, ${wrong.length} different` +
      (meant.length ? `, and ${meant.length} that are meant to be (${values.skip})` : '') +
      `. ${refused} were refused. ${names.length} files, ${files.length} different.`,
  )
  if (wrong.length || files.length || a.said.length !== b.said.length) process.exitCode = 1
} finally {
  h.end()
}
