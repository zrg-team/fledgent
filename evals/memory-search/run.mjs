// Does a search find the right note? It asks the real memory program, in a made-up home.
//
//   npm run eval memory-search                          the program in dist
//   npm run eval memory-search -- --program <file>      another one
//   npm run eval memory-search -- --save                keeps the numbers as the ones to compare with
//
// How good are the search words that Fledgent asks for? Give the question to a model, and its answer
// back. No eval asks a model by itself.
//
//   npm run eval memory-search -- --question ask.txt    writes the question about the 48 notes
//   npm run eval memory-search -- --answer said.txt     measures with the words of this answer
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { built, home, memory, noteFile } from '../home.mjs'

const here = import.meta.dirname
const saved = path.join(here, 'results.json'),
  own = path.join(here, 'private/own.json')
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const FIRST = 3,
  SHOWN = 12

/** Writes the notes into a project, whose clients share them, and starts the program. */
function shop(program, notes) {
  const h = home(),
    folder = h.dir('kept/projects/shop')
  for (const [name, text] of notes) fs.writeFileSync(path.join(folder, name + '.md'), text)
  const root = h.dir('shop')
  const { ask, end } = memory(program, {
    ...{ home: h.base, neutral: [], kept: h.dir('kept'), told: [] },
    projects: [{ id: 'shop', root, base: root, share: true }],
  })
  return {
    ask,
    read: (name) => fs.readFileSync(path.join(folder, name + '.md'), 'utf8'),
    end: async () => {
      await end()
      h.end()
    },
  }
}
const wordless = (note) => noteFile({ ...note, search: undefined })

/**
 * The question for the search words of these notes, as Fledgent asks it. With an answer, the notes
 * with the words that Fledgent takes from it.
 */
async function asks(program, notes, language, answer) {
  const { ask, read, end } = shop(
    program,
    notes.map((n) => [n.name, wordless(n)]),
  )
  const [task] = await ask('look', { place: 'shop', words: true })
  const think = (answers) => ask('think', { ...task, language, answers, skipped: [] })
  const [{ id, prompt }] = (await think({})).requests
  if (answer !== undefined) {
    await think({ [id]: answer })
    const { places } = await ask('tidy', { place: 'shop' })
    await ask('apply', { place: 'shop', change: places[0].changes.find((c) => c.kind === 'words').id })
  }
  const all = notes.map((n) => ({ ...n, search: /^search: *(.*)$/m.exec(read(n.name))?.[1] }))
  await end()
  return { prompt, notes: all }
}

/** What finds something in these notes. */
async function project(program, notes) {
  const { ask, end } = shop(program, notes)
  // Notes with the same text are one memory, so one can have several names.
  const names = new Map()
  for (const { id } of (await ask('place', { id: 'shop' })).list) {
    const { copies } = await ask('read', { id })
    names.set(
      id,
      copies.map((c) => path.basename(c.file.replaceAll('\\', '/'), '.md')),
    )
  }
  return {
    /** What a session finds with `freehand memory find`. */
    agents: async (text) => {
      const { lines } = await ask('search', { place: 'shop', text, count: SHOWN })
      return lines.map((line) => [/^- (\S+)/.exec(line)[1]])
    },
    /** What people find on the page Memory. */
    page: async (text) => {
      const { list } = await ask('find', { place: 'shop', text, count: SHOWN })
      return list.map((hit) => names.get(hit.id))
    },
    end,
  }
}

/** How often the right note is among the first three and among all that are shown. */
async function count(find, asks) {
  const places = []
  for (const { text, right } of asks) {
    const found = await find(text)
    places.push(found.findIndex((names) => names.some((name) => right.includes(name))))
  }
  return [FIRST, SHOWN].map((most) => places.filter((at) => at >= 0 && at < most).length)
}
const asked = (questions, by) => questions.map((q) => ({ text: q[by], right: q.right }))

/** All numbers for one set of notes. `sets` has the questions by the name of their column. */
async function measure(program, notes, sets, none) {
  const p = await project(program, notes)
  const all = {}
  for (const who of ['agents', 'page']) {
    all[who] = {}
    for (const [name, asks] of Object.entries(sets)) all[who][name] = await count(p[who], asks)
    if (!none) continue
    all[who].none = 0
    for (const text of none) all[who].none += (await p[who](text)).length ? 1 : 0
  }
  await p.end()
  return all
}

const fromHere = (name) => read(path.join(here, name))
/** The made-up notes. These numbers are the same on every computer. */
export async function madeUp(program, few = fromHere('notes.json')) {
  const crowd = fromHere('crowd.json')
  const { easy, hard, none } = fromHere('questions.json')
  const sets = {
    easy: asked(easy, 'typed'),
    hard: asked(hard, 'typed'),
    agent: asked(hard, 'agent'),
  }
  const results = {}
  for (const [name, notes] of [
    ['48 notes', few],
    ['648 notes', [...few, ...crowd]],
  ])
    for (const words of [false, true]) {
      const files = notes.map((n) => [n.name, words ? noteFile(n) : wordless(n)])
      results[name + (words ? ', with search words' : '')] = await measure(program, files, sets, none)
    }
  return results
}

/** The notes of the person who runs it, as copies. Only the numbers are shown. */
async function ownNotes(program) {
  const { notes: from, questions, search } = read(own)
  const files = fs.readdirSync(from).filter((name) => name.endsWith('.md') && name !== 'MEMORY.md')
  const notes = files.map((file) => {
    const text = fs.readFileSync(path.join(from, file), 'utf8').replaceAll('\r', '')
    return [/^name: *(\S+)/m.exec(text)?.[1] ?? path.basename(file, '.md'), text]
  })
  const sets = { hard: asked(questions, 'typed'), agent: asked(questions, 'agent') }
  const label = `${notes.length} own notes`
  const words = notes.map(([name, text]) => [
    name,
    search[name] && !/^search:/m.test(text)
      ? text.replace(/^---\n/, `---\nsearch: ${search[name]}\n`)
      : text,
  ])
  return {
    [label]: await measure(program, notes, sets),
    [label + ', with search words']: await measure(program, words, sets),
  }
}

const columns = { easy: 'easy', hard: 'hard', agent: 'hard, by an agent', none: 'no answer' }
/** `31 (38)` is 31 among the first three and 38 among all that are shown. */
const cell = (value) => (Array.isArray(value) ? `${value[0]} (${value[1]})` : String(value ?? ''))
function table(results, who, before = {}) {
  const keys = Object.keys(columns).filter((k) =>
    Object.values(results).some((r) => r[who][k] !== undefined),
  )
  const rows = Object.entries(results).map(([name, all]) => [
    name,
    ...keys.map((k) => {
      const [now, was] = [cell(all[who][k]), cell(before[name]?.[who]?.[k])]
      return was && was !== now ? `${now}, was ${was}` : now
    }),
  ])
  const head = ['', ...keys.map((k) => columns[k])]
  const wide = head.map((_, i) => Math.max(...[head, ...rows].map((row) => row[i].length)))
  return [head, ...rows].map((row) => row.map((t, i) => t.padEnd(wide[i])).join('   ')).join('\n')
}

async function main() {
  const { values } = parseArgs({
    options: {
      ...{ program: { type: 'string', default: built('memory') }, save: { type: 'boolean' } },
      ...{ question: { type: 'string' }, answer: { type: 'string' } },
      // The hard questions are in both languages of the app.
      language: { type: 'string', default: 'Tiếng Việt' },
    },
  })
  const { program, question, answer, language } = values
  let notes
  if (question ?? answer) {
    const said = answer && fs.readFileSync(answer, 'utf8')
    const all = await asks(program, fromHere('notes.json'), language, said)
    if (question) return fs.writeFileSync(question, all.prompt)
    notes = all.notes
    const count = notes.filter((n) => n.search).length
    console.log(`The answer has search words for ${count} of ${notes.length} notes.\n`)
  }
  const before = fs.existsSync(saved) ? read(saved) : {}
  const results = await madeUp(program, notes)
  const mine = fs.existsSync(own) && !notes ? await ownNotes(program) : undefined
  console.log(
    `Is the right note among the first ${FIRST}? In brackets: among the ${SHOWN} that are shown.\n` +
      'Of 30 easy and 46 hard questions. Of 12 questions without an answer, so many still find something.\n',
  )
  for (const [who, title] of [
    ['agents', 'What a session finds (freehand memory find)'],
    ['page', 'What people find on the page Memory'],
  ]) {
    console.log(`${title}\n${table(results, who, before)}\n`)
    if (mine) console.log(`${table(mine, who)}\n`)
  }
  const short = JSON.stringify(results, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]')
  if (values.save && !notes) fs.writeFileSync(saved, short + '\n')
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
