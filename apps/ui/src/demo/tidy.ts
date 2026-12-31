import type {
  MemoryDone,
  MemoryTidy,
  Request,
  TidyChange,
  TidyDone,
  TidyFact,
  TidyFate,
  TidyPlace,
} from '@fledgent/contracts'
import { AppError, type Messages } from '@fledgent/i18n'
import * as own from './memory'
import type { Note } from './memory'
import { comparing, stopped } from './progress'

type MemoryRequest = Extract<Request, { op: `memory${string}` }>
export const isMemory = (r: Request): r is MemoryRequest => r.op.startsWith('memory')

const say = (name: keyof Messages['tidyText']) => `{{tidyText.${name}}}`
/** What a client finds in the sample. The names are those of the notes, and the first one stays. */
type Idea = Pick<TidyChange, 'kind' | 'summary' | 'reason'> & {
  place: string
  notes: string[]
  text?: string
  gone?: TidyFact[]
  added?: TidyFact[]
  proof?: [name: string, quote: string][]
  /** It is not safe, but it is made where everything goes by itself. */
  guess?: true
  fate?: TidyFate
  picks?: number[]
}
const ideas: Idea[] = [
  {
    ...{ place: 'demo-0', kind: 'merge', notes: ['tests', 'checks'] },
    ...{ summary: say('merge'), reason: say('mergeWhy') },
    text: `{{memoryText.tests}}\n\n${say('links')}`,
    gone: [{ note: 1, part: 'text', text: '{{memoryText.checks}}' }],
  },
  {
    ...{ place: 'demo-0', kind: 'update', notes: ['pages'] },
    ...{ summary: say('update'), reason: say('updateWhy') },
    text: `${say('pagesNew')} ${say('pagesRest')}`,
    gone: [{ note: 0, part: 'text', text: '{{memoryText.pages}}' }],
    added: [{ part: 'text', text: say('pagesNew') }],
    proof: [['cursor', say('cursorSays')]],
  },
  {
    ...{ place: 'demo-0', kind: 'conflict', notes: ['flags', 'small'], picks: [0, 1] },
    ...{ summary: say('flags'), reason: say('conflictWhy') },
    proof: [
      ['flags', say('flagsSays')],
      ['small', say('smallSays')],
    ],
  },
  {
    ...{ place: 'demo-0', kind: 'update', notes: ['board'], guess: true },
    ...{ summary: say('board'), reason: say('boardWhy') },
    text: `${say('boardNew')} ${say('boardFlags')}`,
    gone: [{ note: 0, part: 'text', text: '{{memoryText.board}}' }],
    added: [
      { part: 'text', text: say('boardNew') },
      { part: 'text', text: say('boardFlags'), doubt: true },
    ],
    proof: [['flags', say('flagsFile')]],
  },
  {
    ...{ place: 'demo-0', kind: 'merge', notes: ['cursor', 'slow'], fate: 'leave' },
    ...{ summary: say('slow'), reason: say('slowWhy') },
    text: '{{memoryText.cursor}}',
    gone: [{ note: 1, part: 'text', text: say('slowLost'), doubt: true }],
  },
  {
    ...{ place: 'marketing-site', kind: 'conflict', notes: ['launch', 'freeze'] },
    ...{ summary: say('conflict'), reason: say('conflictWhy') },
    proof: [
      ['launch', say('launchSays')],
      ['freeze', '{{memoryText.freeze}}'],
    ],
  },
]
/** What each of these notes is also found by. A client has no words for the others. */
const others: Record<string, keyof Messages['tidyText']> = {
  tests: 'testsWords',
  small: 'smallWords',
  packages: 'packagesWords',
  cursor: 'cursorWords',
  migrations: 'migrationsWords',
  contract: 'contractWords',
  cookie: 'cookieWords',
  slow: 'slowWords',
  logs: 'logsWords',
}
/** When somebody has compared the notes of a place. */
const looked = new Map<string, number>()
/** The notes for which a client was asked about search words. */
const asked = new Set<string>()
/** Suggestions that the user does not want, or has made and taken back. */
const left = new Set<string>()
const done = new Map<string, (TidyDone & { change: string })[]>()
/** What the user has chosen for all places, and for some of them. */
type Choice = Pick<MemoryTidy, 'auto' | 'client'>
let every: Choice = { auto: false, client: null },
  turn = 0
const chosen = new Map<string, Choice>()
const choiceOf = (place = '') => chosen.get(place) ?? every
export const tidiesItself = (place: string) => choiceOf(place).auto

const side = (n: Note) => ({ id: n.id, title: n.title ?? n.text, seen: String(n.at) })
/** The notes that Claude Code has here and that can be changed. */
const noted = (place: string) =>
  own.notesIn(place).filter((n) => !n.own && !n.by && n.clients.includes('claude'))
function changesIn(place: string): TidyChange[] {
  const notes = own.notesIn(place),
    find = (name: string) => notes.find((n) => n.name === name)
  const none = { summary: '', reason: '', gone: [], added: [], proof: [], checked: true }
  const found = ideas.flatMap(({ place: at, notes: names, text, ...idea }): TidyChange[] => {
    const { proof = [], guess, ...rest } = idea,
      all = names.map(find)
    if (at !== place || !looked.has(place) || !all.every((n) => !!n)) return []
    const fate = idea.kind === 'conflict' ? 'ask' : (idea.fate ?? 'make')
    return [
      {
        ...{ ...none, ...rest, id: names.join(), notes: all.map(side), fate },
        safe: fate === 'make' && !guess,
        ...(text && { new: { head: { title: all[0]!.title }, text } }),
        proof: proof.flatMap(([name, quote]) => {
          const n = find(name)
          return n ? [{ ...side(n), quote }] : []
        }),
      },
    ]
  })
  const lost = noted(place).filter((n) => n.reach === 'lost')
  const free = lost.map((n): TidyChange => {
    const line = `- [${n.title}](${n.name}.md)`
    return {
      ...{ ...none, id: n.id, kind: 'list', notes: [side(n)], safe: true, fate: 'make' },
      added: [{ part: 'line', text: line }],
    }
  })
  const named = wordless(place).filter((n) => asked.has(n.id) && others[n.name])
  const words: TidyChange = {
    ...{
      ...none,
      id: `words ${place}`,
      kind: 'words',
      notes: named.map(side),
      safe: true,
      fate: 'make',
    },
    added: named.map((n, note) => ({ note, part: 'search', text: say(others[n.name]!) })),
  }
  const made = new Set(done.get(place)?.map((d) => d.change))
  const all = [...found, ...free, ...(named.length ? [words] : [])]
  return all.filter((c) => !left.has(c.id) && !made.has(c.id))
}
/** Notes that are only found by what they say. */
const wordless = (place: string) => noted(place).filter((n) => !n.search)
function roomOf(id: string): TidyPlace {
  const notes = noted(id),
    book = own.notesIn(id).filter((n) => n.own).length,
    at = looked.get(id) ?? 0
  const letters = notes.length * 460 + 6000,
    open = wordless(id).filter((n) => !asked.has(n.id)).length
  return {
    ...{ id, at, questions: 2, tokens: Math.round(letters / 4), clients: ['claude'] },
    ...{ notes: notes.length > 1 ? notes.length : 0, fresh: notes.filter((n) => n.at > at).length },
    missed: 0,
    words: { notes: open, questions: open && 1, tokens: open && open * 185 + 500 },
    theirs: book ? { codex: book } : {},
    changes: changesIn(id),
    done: (done.get(id) ?? []).map(({ change: _, ...d }) => d),
  }
}
/** The one that is wrong says what the right one says. */
function follow(place: string, c: TidyChange, right: number): TidyChange {
  const [wrong] = c.notes.filter((_, i) => i !== right),
    said = (id: string) => c.proof.find((p) => p.id === id)!.quote,
    [from, to] = [said(wrong!.id), said(c.notes[right]!.id)]
  const { text } = own.notesIn(place).find((n) => n.id === wrong!.id)!
  return {
    ...c,
    notes: [wrong!],
    new: { head: { title: wrong!.title }, text: text.replace(from, to) },
    gone: [{ note: 0, part: 'text', text: from }],
    added: [{ part: 'text', text: to }],
    proof: c.proof.filter((p) => p.id !== wrong!.id),
  }
}
/** Notes that only get search words stay as they are. */
function name(place: string, c: TidyChange, byItself: boolean) {
  const token = own.giveWords(new Map(c.notes.map((n, i) => [n.id, c.added[i]!.text])))
  const { kind, summary, reason, gone, proof } = c
  const entry = {
    ...{ token, kind, id: null, title: '', less: 0, summary, reason, gone, proof },
    ...{ auto: byItself, at: Date.now() + ++turn / 1000, change: c.id, count: c.notes.length },
    ...{ added: c.added.slice(0, 5), notes: c.notes.slice(0, 5) },
  }
  done.set(place, [entry, ...(done.get(place) ?? [])])
  return token
}
function make(place: string, given: TidyChange, byItself = false, right?: number) {
  if (given.kind === 'words') return name(place, given, byItself)
  const c = right === undefined ? given : follow(place, given, right)
  const old = c.notes.map((s) => own.notesIn(place).find((n) => n.id === s.id)!),
    [first] = old
  const next = c.new ? { ...first!, text: c.new.text, at: Date.now() } : { ...first!, reach: undefined }
  const token = own.swap(old, next)
  const { kind, summary, reason, gone, added, proof } = c
  const entry = {
    ...{ token, kind, id: next.id, title: next.title ?? '', less: old.length - 1 },
    ...{ summary, auto: byItself, at: Date.now() + ++turn / 1000, change: c.id },
    ...{ reason, gone, added, proof, ...(byItself && !c.safe && { guess: true as const }) },
  }
  // What the app has changed itself is nothing new to compare.
  if (looked.has(place)) looked.set(place, Date.now())
  done.set(place, [entry, ...(done.get(place) ?? [])])
  return token
}

/** What the user has to decide here. */
const waitsIn = (place: string) =>
  changesIn(place).filter((c) => !tidiesItself(place) || c.fate === 'ask')
/** Compares the notes of a place, and makes what needs nobody where that is turned on. */
function look(place: string, only?: 'words') {
  if (!only) looked.set(place, Date.now())
  for (const n of wordless(place)) asked.add(n.id)
  const all = tidiesItself(place) ? changesIn(place).filter((c) => c.fate === 'make') : []
  // A note that goes into another one is still there for its words.
  all.sort((a, b) => Number(b.kind === 'words') - Number(a.kind === 'words'))
  for (const c of all) make(place, c, true)
  return all.reduce((n, c) => n + (c.kind === 'words' ? c.notes.length : 1), 0)
}

export const sampleMemory = {
  ...own.sampleMemory,
  async tidy(place?: string, seen?: string): Promise<MemoryTidy | null> {
    const now = comparing(),
      rev = [own.rev, turn, now?.since, now?.step].join('.')
    if (rev === seen) return null
    const rooms = own.samplePlaces.filter((p) => !place || p === place).map(roomOf)
    return {
      ...{ rev, ...choiceOf(place), problem: null },
      except: place ? [] : own.samplePlaces.filter((p) => tidiesItself(p) !== every.auto),
      places: rooms.filter((p) => place || p.notes || p.changes.length || p.done.length),
      run: now
        ? {
            ...{ place: now.r.place ?? null, client: now.r.client ?? 'claude', auto: false },
            ...{ id: now.run, since: now.since, step: now.step, steps: now.steps },
          }
        : null,
    }
  },
}

/** Does to the sample what the real request would do to the files of the clients. */
export function changeMemory(r: MemoryRequest): MemoryDone {
  const none = { id: null, token: null }
  turn++
  switch (r.op) {
    case 'memoryLook': {
      if (stopped.has(r)) return { ...none, found: 0, stopped: true }
      const places = r.place ? [r.place] : own.samplePlaces
      const before = places.flatMap(changesIn).length
      const made = places.reduce((sum, place) => sum + look(place, r.words ? 'words' : undefined), 0)
      return { ...none, found: Math.max(0, places.flatMap(waitsIn).length - before), made }
    }
    case 'memoryStop':
      return none
    case 'memoryLeave':
      if (r.back) left.delete(r.change)
      else left.add(r.change)
      return none
    case 'memoryApply': {
      const all = changesIn(r.place).filter((c) => (r.change ? c.id === r.change : c.safe))
      if (!all.length) throw new AppError('memoryGone')
      const tokens = all.map((c) => make(r.place, c, false, r.right))
      return {
        id: all[0]!.kind === 'words' ? null : all[0]!.notes[0]!.id,
        token: tokens.at(-1)!,
        tokens,
      }
    }
    case 'memoryAuto': {
      const { place, on } = r,
        before = choiceOf(place),
        choice = { auto: on, client: r.client === undefined ? before.client : r.client }
      if (place) chosen.set(place, choice)
      else {
        if (on !== before.auto) chosen.clear()
        every = choice
      }
      if (on) for (const x of place ? [place] : own.samplePlaces) look(x)
      return none
    }
    case 'memoryRestore': {
      const out = [r.token]
        .flat()
        .reverse()
        .map((token) => {
          for (const [place, list] of done) {
            const entry = list.find((d) => d.token === token)
            if (!entry) continue
            // A contradiction is still one.
            if (entry.kind !== 'conflict') left.add(entry.change)
            done.set(
              place,
              list.filter((d) => d !== entry),
            )
          }
          return own.changeMemory({ op: 'memoryRestore', token })
        })
      return out.at(-1)!
    }
    default:
      return own.changeMemory(r)
  }
}
