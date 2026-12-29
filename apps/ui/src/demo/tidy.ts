import type {
  MemoryDone,
  MemoryTidy,
  Request,
  TidyChange,
  TidyDone,
  TidyFact,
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
    ...{ place: 'marketing-site', kind: 'conflict', notes: ['launch', 'freeze'] },
    ...{ summary: say('conflict'), reason: say('conflictWhy') },
    proof: [
      ['launch', say('launchSays')],
      ['freeze', '{{memoryText.freeze}}'],
    ],
  },
]
/** When somebody has compared the notes of a place. */
const looked = new Map<string, number>()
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
  const found = ideas.flatMap(({ place: at, notes: names, text, proof = [], ...idea }): TidyChange[] => {
    const all = names.map(find)
    if (at !== place || !looked.has(place) || !all.every((n) => !!n)) return []
    return [
      {
        ...{ ...none, ...idea, id: names.join(), notes: all.map(side), safe: idea.kind !== 'conflict' },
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
      ...{ ...none, id: n.id, kind: 'list', notes: [side(n)], safe: true },
      added: [{ part: 'line', text: line }],
    }
  })
  const made = new Set(done.get(place)?.map((d) => d.change))
  return [...found, ...free].filter((c) => !left.has(c.id) && !made.has(c.id))
}
function roomOf(id: string): TidyPlace {
  const notes = noted(id),
    book = own.notesIn(id).filter((n) => n.own).length,
    at = looked.get(id) ?? 0
  const letters = notes.length * 460 + 6000
  return {
    ...{ id, at, questions: 2, tokens: Math.round(letters / 4), clients: ['claude'] },
    ...{ notes: notes.length > 1 ? notes.length : 0, fresh: notes.filter((n) => n.at > at).length },
    theirs: book ? { codex: book } : {},
    changes: changesIn(id),
    done: (done.get(id) ?? []).map(({ change: _, ...d }) => d),
  }
}
function make(place: string, c: TidyChange, byItself = false) {
  const old = c.notes.map((s) => own.notesIn(place).find((n) => n.id === s.id)!),
    [first] = old
  const next = c.new ? { ...first!, text: c.new.text, at: Date.now() } : { ...first!, reach: undefined }
  const token = own.swap(old, next)
  const entry = {
    ...{ token, kind: c.kind, id: next.id, title: next.title ?? '', less: old.length - 1 },
    ...{ summary: c.summary, auto: byItself, at: Date.now(), change: c.id },
  }
  // What the app has changed itself is nothing new to compare.
  if (looked.has(place)) looked.set(place, Date.now())
  done.set(place, [entry, ...(done.get(place) ?? [])])
  return token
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
      for (const p of places) looked.set(p, Date.now())
      return { ...none, found: places.flatMap(changesIn).length - before }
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
      const tokens = all.map((c) => make(r.place, c))
      return { id: all[0]!.notes[0]!.id, token: tokens.at(-1)!, tokens }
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
      for (const p of on ? (place ? [place] : own.samplePlaces) : []) {
        looked.set(p, Date.now())
        for (const c of changesIn(p)) if (c.safe) make(p, c, true)
      }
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
            left.add(entry.change)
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
