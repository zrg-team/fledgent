import {
  clientFacts,
  clients,
  each,
  marksIn,
  wordsOf,
  type Client,
  type Memory,
  type MemoryDone,
  type MemoryFull,
  type MemoryGone,
  type MemoryHit,
  type MemoryHits,
  type MemoryHome,
  type MemoryHow,
  type MemoryKind,
  type MemoryPage,
  type MemoryPlace,
  type MemoryStart,
  type MemoryUses,
  type MemoryWay,
  type Request,
  type StoredSession,
  type TeamAsk,
  type TeamNotes,
} from '@fledgent/contracts'
import { sampleUses } from './memoryUse'
import { AppError, createTranslator, matchLocale, type Messages } from '@fledgent/i18n'
import { degrees } from '../components/graph/physics'
import { localizeSample } from './localize'
import { messageSession } from './messages'
import { sampleStorage } from './storage'

type Name = Exclude<keyof Messages['memoryText'], `${string}_`>
export type Note = {
  id: string
  /** Other notes name it so. */
  name: string
  place: string
  kind: MemoryKind
  /** Missing when it is only the start of the text. */
  title?: string
  text: string
  /** Other words that it is found by. */
  search?: string
  clients: Client[]
  /** The client that wrote it, when it is not the first of those. */
  from?: Client
  at: number
  /** Codex has written it by itself. */
  own?: MemoryHow
  /** Nothing leads to it, or only another note. */
  reach?: 'linked' | 'lost'
  waits?: boolean
  mine?: boolean
  by?: string
  /** Only this member of the team knows it. */
  member?: string
}
const hour = 3600000,
  week = 7 * 24 * hour
const now = Date.now()
const all = 'all',
  other = 'marketing-site'
const everybody = [...clients]
/** The projects in which all clients use one memory. */
const shared = new Set<string>()
export function shareMemory(id: string, on: boolean) {
  rev++
  if (on) shared.add(id)
  else shared.delete(id)
}
const writerOf = (n: Note) => n.from ?? n.clients[0]!
/** Who knows it. What a client keeps for itself is not shared. */
const knownTo = (n: Note) =>
  n.member || (shared.has(n.place) && !n.own && !n.by) ? everybody : n.clients

/** `hours` is how long ago it was written. */
const note = (
  place: string,
  name: Name,
  kind: MemoryKind,
  hours: number,
  more: Partial<Note> = {},
): Note => ({
  ...{ id: place + '.' + name, name, place, kind, clients: ['claude'], at: now - hours * hour },
  ...{ title: `{{memoryText.${name}_}}`, text: `{{memoryText.${name}}}`, ...more },
})
let notes: Note[] = [
  note('demo-0', 'scroll', 'project', 0.6),
  note('demo-0', 'tests', 'feedback', 5, { clients: everybody }),
  note('demo-0', 'cursor', 'project', 7),
  note('demo-0', 'status', 'project', 21, { clients: ['claude', 'codex'], from: 'codex' }),
  note('demo-0', 'flags', 'project', 31, { text: '{{memoryText.flags}} {{tidyText.flagsSays}}' }),
  note('demo-0', 'phone', 'project', 52),
  note('demo-0', 'migrations', 'project', 77, { clients: ['claude', 'codex'], from: 'codex' }),
  note('demo-0', 'designs', 'reference', 98, { clients: everybody, from: 'opencode' }),
  note('demo-0', 'small', 'feedback', 120, { text: '{{memoryText.small}} {{tidyText.smallSays}}' }),
  note('demo-0', 'checks', 'feedback', 150, { text: '{{memoryText.checks}} {{tidyText.links}}' }),
  note('demo-0', 'contract', 'project', 170, { clients: ['claude', 'codex'] }),
  note('demo-0', 'release', 'feedback', 214, { clients: everybody, search: 'ship, rollout, phát hành' }),
  note('demo-0', 'board', 'reference', 260),
  note('demo-0', 'search', 'project', 300),
  note('demo-0', 'slow', 'project', 350, { reach: 'linked' }),
  note('demo-0', 'packages', 'feedback', 402),
  note('demo-0', 'cookie', 'project', 460),
  note('demo-0', 'words', 'feedback', 520, { by: 'designer' }),
  note('demo-0', 'logs', 'reference', 610),
  note('demo-0', 'sample', 'project', 700, { reach: 'lost' }),
  note('demo-0', 'pages', 'project', 780, { text: '{{memoryText.pages}} {{tidyText.pagesRest}}' }),
  note('demo-0', 'role', 'user', 900),
  note('demo-1', 'refunds', 'project', 3, { clients: ['codex'], own: 'handbook' }),
  note('demo-1', 'twice', 'project', 26, { clients: ['claude', 'codex'] }),
  note('demo-1', 'reviewed', 'session', 49, { clients: ['codex'], own: 'recap' }),
  note('demo-1', 'cents', 'project', 190, { clients: everybody }),
  note('demo-1', 'sandbox', 'feedback', 240, { clients: ['claude', 'opencode'] }),
  note('demo-1', 'provider', 'reference', 410),
  note('demo-2', 'offline', 'project', 130, { clients: ['opencode'], mine: true }),
  note('demo-2', 'apart', 'feedback', 310, { clients: everybody, mine: true }),
  note(other, 'launch', 'project', 44),
  note(other, 'freeze', 'project', 90),
  note(other, 'voice', 'feedback', 280),
  note(other, 'pictures', 'reference', 330),
  note(all, 'language', 'feedback', 62, { clients: everybody, mine: true }),
  note(all, 'why', 'feedback', 400, { clients: ['claude'], mine: true }),
  note(all, 'handbook', 'reference', 720, { clients: ['codex'], mine: true }),
]
const folders = [
  ...['atlas-demo', 'payments-api', 'notes-app'].map((name, n) => ({ id: 'demo-' + n, name })),
  { id: other, name: other },
]
const guides = [
  { id: 'guide-claude', file: '~/.claude/CLAUDE.md', clients: ['claude', 'opencode'] as Client[] },
  { id: 'guide-codex', file: '~/.codex/AGENTS.md', clients: ['codex'] as Client[] },
].map((g) => ({ ...g, text: '{{demo.guideHome}}' }))
/** The lists of notes that the user has changed. */
const lists = new Map<string, string>()
/** What was removed or changed, and the way back. It says what is there again. */
const kept = new Map<string, { back: () => string | null; gone?: MemoryGone }>()
const off = new Set<Client>()
let made = 0
/** Every change makes it larger. */
export let rev = 1

/** The words on the screen. What is looked for is in the language of the user, and so are the links. */
const said = (text: string) =>
  localizeSample(text, createTranslator(matchLocale([document.documentElement.lang])))
const named = /\[\[([^\]]+)\]\]/g
/** A member also names those of the project, but nobody else names those of a member. */
const beside = (n: Note, name: string) => {
  const near = notes.filter((x) => x.place === n.place && x.name === name && x !== n)
  return near.find((x) => x.member === n.member) ?? near.find((x) => !x.member)
}
const links = (n: Note) =>
  [...said(n.text).matchAll(named)].flatMap(([, name]) => beside(n, name!) ?? [])
/** The text without its signs, and with the titles of the notes that it names. */
const plain = (n: Note) =>
  said(n.text)
    .replace(named, (_, name: string) => said(beside(n, name)?.title ?? name))
    .replace(/[*`]/g, '')
    .split(/\s+/)
    .join(' ')
const titleOf = (n: Note) => {
  if (n.title) return n.title
  const text = plain(n)
  return text.length > 90 ? text.slice(0, 89).replace(/\s\S*$/, '') + '…' : text
}
/** Those of one place, or all of them. The newest comes first. */
const place = (id?: string) =>
  notes.filter((n) => id === undefined || n.place === id).sort((a, b) => b.at - a.at)
export { place as notesIn }
export const samplePlaces = [all, ...folders.map((f) => f.id)]
/** Puts one note in the place of some others. Answers how to take that back. */
export function swap(old: Note[], next: Note) {
  const token = 'kept-' + ++made
  kept.set(token, {
    back() {
      notes = [...notes.filter((n) => n.id !== next.id), ...old]
      return next.id
    },
  })
  rev++
  notes = [...notes.filter((n) => !old.includes(n)), next]
  return token
}

/** Gives these notes words that a search also finds them by. */
export function giveWords(words: ReadonlyMap<string, string>) {
  const token = 'kept-' + ++made
  const set = (search?: string) => {
    notes = notes.map((n) => (words.has(n.id) ? { ...n, search: search ?? words.get(n.id) } : n))
  }
  kept.set(token, { back: () => (set(''), null) })
  rev++
  set()
  return token
}

function waysTo(id: string): Record<Client, MemoryWay> {
  const told: MemoryWay = { how: id === other || id === all ? 'none' : 'told', file: '' }
  if (id === all)
    return {
      ...each(() => told),
      claude: { how: 'rule', file: '~/.claude/rules/fledgent.md' },
      codex: { how: 'entry', file: guides[1]!.file },
      opencode: { how: 'shared', file: guides[0]!.file, with: 'claude' },
    }
  const note: MemoryWay = { how: 'note', file: `~/.claude/projects/-Projects-${nameOf(id)}/memory` }
  if (shared.has(id)) return each(() => note)
  return {
    ...each(() => told),
    claude: note,
    ...(!off.has('codex') && {
      codex: { how: 'later', file: '~/.codex/memories/extensions/ad_hoc/notes' },
    }),
  }
}
/** A project that was added has a place for memories, too. */
export function addFolder(id: string, name: string, found: Memory[] = []) {
  const old = folders.findIndex((f) => f.id === name)
  if (old >= 0) {
    folders.splice(old, 1)
    notes = notes.map((n) => (n.place === name ? { ...n, place: id } : n))
  } else
    notes = [
      ...notes,
      ...found.map(({ id: own, kind, title, clients, at }): Note => {
        return { id: own, name: own, place: id, kind, title, text: title, clients, at }
      }),
    ]
  folders.push({ id, name })
  rev++
}
const nameOf = (id: string) => folders.find((f) => f.id === id)?.name ?? ''
const howOf = (n: Note, c: Client): MemoryHow => {
  if (n.own) return n.own
  if (n.by) return 'helper'
  const { how } = waysTo(n.place)[c]
  return how === 'shared' ? 'entry' : how === 'none' ? 'note' : how
}
function card(n: Note): Memory {
  return {
    ...{ id: n.id, place: n.place, kind: n.kind, title: titleOf(n), at: n.at, clients: knownTo(n) },
    text: plain(n).slice(0, 260),
    hows: [...new Set(knownTo(n).map((c) => howOf(n, c)))],
    edits: !n.own,
    ...(!n.mine && { from: writerOf(n) }),
    ...(knownTo(n).includes('claude') && n.place !== all && { reach: n.reach ?? 'start' }),
    ...{ by: n.by, mine: n.mine || undefined, waits: n.waits || undefined, member: n.member },
  }
}
/** The list of notes that Claude Code starts with. */
function startOf(id: string): MemoryStart | null {
  const noted = place(id).filter(
    (n) => knownTo(n).includes('claude') && !n.by && !n.reach && !n.member,
  ).length
  if (id === all || !noted) return null
  const file = waysTo(id).claude.file + '/MEMORY.md',
    bytes = (noted + 1) * 118
  return {
    ...{ id: 'start-' + id, client: 'claude', file },
    ...{ lines: noted + 2, bytes, maxLines: 200, maxBytes: 25000 },
  }
}
function placeOf(id: string): MemoryPlace {
  const list = place(id)
  const wires = list.flatMap((n, i) => links(n).map((to): [number, number] => [i, list.indexOf(to)]))
  const count = <K extends string>(keys: K[]) =>
    keys.reduce<Partial<Record<K, number>>>((sum, k) => ({ ...sum, [k]: (sum[k] ?? 0) + 1 }), {})
  const degree = degrees(list.length, wires),
    order = list.map((_, i) => i).sort((a, b) => degree[b]! - degree[a]!)
  return {
    id,
    agent: id.startsWith('demo-') ? id : null,
    folder: id === all ? null : '~/Projects/' + nameOf(id),
    near: null,
    ...{ name: nameOf(id), there: true, count: list.length },
    kinds: count(list.map((n) => n.kind)),
    clients: count(list.flatMap(knownTo)),
    at: list[0]?.at ?? 0,
    week: list.filter((n) => n.at > Date.now() - week).length,
    dots: order.map((i) => list[i]!.kind),
    wires: wires.map(([a, b]) => [order.indexOf(a), order.indexOf(b)]),
  }
}

/** A computer whose agents have worked on a few projects for some weeks. */
export const sampleMemory = {
  async home(seen?: string): Promise<MemoryHome | null> {
    if (seen === String(rev)) return null
    const dirs: Partial<Record<Client, string>> = {
      claude: '~/.claude/projects',
      codex: '~/.codex/memories',
      opencode: '~/.config/opencode/AGENTS.md',
    }
    return {
      rev: String(rev),
      total: notes.length,
      clients: clients.map((client) => {
        const own = notes.filter((n) => knownTo(n).includes(client))
        return {
          ...{ client, on: !!clientFacts[client].memory.writes && !off.has(client) },
          ...{ dir: dirs[client] ?? '~/.' + client, there: true, count: own.length },
          places: new Set(own.map((n) => n.place).filter((p) => p !== all)).size,
          bytes: own.reduce((sum, n) => sum + 260 + said(n.text).length, 0),
          at: Math.max(0, ...own.map((n) => n.at)),
          waits: client === 'codex' ? own.filter((n) => n.waits).length : 0,
        }
      }),
      all: placeOf(all),
      places: folders.map((f) => placeOf(f.id)).sort((a, b) => b.at - a.at),
      latest: [...notes]
        .sort((a, b) => b.at - a.at)
        .slice(0, 6)
        .map(card),
    }
  },
  async place(only?: string, seen?: string): Promise<MemoryPage | null> {
    if (seen === String(rev)) return null
    // What all places have together has the rest of what counts everywhere.
    const id = only ?? all
    if (id !== all && !nameOf(id)) throw new AppError('memoryGone')
    const list = place(only)
    return {
      rev: String(rev),
      place: placeOf(id),
      list: list.map(card),
      links: list.flatMap((n, i) => links(n).map((to): [number, number] => [i, list.indexOf(to)])),
      ways: waysTo(id),
      start: startOf(id),
      files:
        id === all ? guides.map((g) => ({ ...g, bytes: 60 + said(g.text).length, there: true })) : [],
      gone: [...kept.values()]
        .flatMap(({ gone }) => (gone && (!only || gone.place === only) ? [gone] : []))
        .reverse(),
      all: notes.filter((n) => n.place === all).length,
    }
  },
  async find(q: { text: string; count: number; place?: string }): Promise<MemoryHits> {
    // Short words say little, so they only count when there is nothing else.
    const typed = wordsOf(q.text),
      long = typed.filter((w) => w.length > 3),
      words = long.length ? long : typed
    // Where a word begins like one of them.
    const starts = (text: string, words: string[]) =>
      marksIn(text, words).filter(([from]) => !/[\p{L}\p{N}]$/u.test(text.slice(0, from)))
    // One word is enough, and the title counts twice.
    const points = (n: Note, word: string) =>
      [said(titleOf(n)), said(titleOf(n)), said(n.text), said(n.search ?? '')].filter(
        (text) => starts(text, [word]).length,
      ).length
    const score = (n: Note) => words.reduce((sum, word) => sum + points(n, word), 0)
    const all = (n: Note) => words.every((word) => points(n, word))
    const found = notes
      .filter((n) => (!q.place || n.place === q.place) && score(n))
      .sort((a, b) => score(b) - score(a) || b.at - a.at)
    const full = found.filter(all),
      // When only a few have all of the words, the others that come close are there, too.
      close = found.filter((n) => !all(n)).slice(0, Math.max(0, 10 - full.length))
    const hit = (n: Note, near: boolean): MemoryHit => {
      const { text } = card(n),
        first = starts(text, words)[0]?.[0] ?? 0,
        part = first > 90 ? '…' + text.slice(text.indexOf(' ', first - 50) + 1) : text
      const [marks, partMarks] = [said(titleOf(n)), part].map((x) => starts(x, words))
      return { ...card(n), part, marks: marks!, partMarks: partMarks!, ...(near && { near }) }
    }
    return {
      total: full.length,
      list: [...full.map((n) => hit(n, false)), ...close.map((n) => hit(n, true))].slice(0, q.count),
    }
  },
  async read(id: string): Promise<MemoryFull> {
    const none = { copies: [], links: [], back: [], missing: [], session: null, whole: null }
    const guide = guides.find((g) => g.id === id)
    if (guide || id.startsWith('start-')) {
      const at = id.slice('start-'.length)
      const line = (n: Note) => `- [${said(titleOf(n))}](${n.name}.md)`
      const text = guide?.text ?? lists.get(id) ?? ['# Memory', '', ...place(at).map(line)].join('\n')
      const file = guide?.file ?? waysTo(at).claude.file + '/MEMORY.md'
      const start = guide ? null : startOf(at)
      const seen = said(text)
      return { card: null, place: null, ways: {}, file, start, text, search: null, seen, ...none }
    }
    const n = notes.find((x) => x.id === id)
    if (!n) throw new AppError('memoryGone')
    const near = (x: Note) => ({ id: x.id, name: x.name, title: titleOf(x), kind: x.kind })
    const ways = waysTo(n.place)
    const hows = new Map<MemoryHow, Client[]>()
    for (const c of knownTo(n)) hows.set(howOf(n, c), [...(hows.get(howOf(n, c)) ?? []), c])
    return {
      card: card(n),
      place: placeOf(n.place),
      ways,
      ...{ file: null, start: null, whole: null },
      text: n.text,
      search: hows.has('note') ? (n.search ?? '') : null,
      seen: String(n.at),
      copies: [...hows].map(([how, own]) => ({
        ...{ how, clients: own, at: n.at, waits: !!n.waits },
        file:
          how === 'told'
            ? ''
            : ways[own[0]!].file + (how === 'note' || how === 'helper' ? `/${n.name}.md` : ''),
      })),
      links: [...new Set(links(n))].map(near),
      back: notes.filter((x) => links(x).includes(n)).map(near),
      missing: [...said(n.text).matchAll(named)].flatMap(([, x]) => (beside(n, x!) ? [] : [x!])),
      session: n.mine ? null : [writerOf(n), n.id],
    }
  },
  async uses(only?: string, seen?: string): Promise<MemoryUses | null> {
    if (seen === String(rev)) return null
    return sampleUses(place(only), String(rev), now)
  },
  async session(client: Client, key?: string): Promise<StoredSession | null> {
    return (
      messageSession(client, key) ??
      (await sampleStorage.sessions({ client, sort: 'new', count: 1 })).list[0] ??
      null
    )
  },
}

type Change =
  | Extract<Request, { op: 'memorySave' | 'memoryRemove' | 'memorySwitch' }>
  | { op: 'memoryRestore'; token: string }
/** Does to the sample what the real change would do to the files of the clients. */
export function changeMemory(r: Change): MemoryDone {
  rev++
  if (r.op === 'memorySwitch') {
    if (r.on) off.delete(r.client)
    else off.add(r.client)
    return { id: null, token: null }
  }
  const token = 'kept-' + ++made
  if (r.op === 'memoryRestore') {
    const old = kept.get(r.token)
    if (!old) throw new AppError('memoryGone')
    kept.delete(r.token)
    return { id: old.back(), token: null }
  }
  const old = notes.find((n) => n.id === r.item)
  /** Puts the old one in the place of the new one, if there was one. */
  const back = (now?: string) => () => {
    notes = [...notes.filter((n) => n.id !== now), ...(old ? [old] : [])]
    return old?.id ?? null
  }
  if (r.op === 'memoryRemove') {
    if (!old) throw new AppError('memoryGone')
    const { place, kind, title, text, clients } = card(old)
    const gone = { token, place, kind, title, text, clients, at: Date.now() }
    kept.set(token, { back: back(), gone })
    notes = notes.filter((n) => n !== old)
    return { id: null, token }
  }
  const guide = guides.find((g) => g.id === r.item)
  if (guide) {
    const { text } = guide
    kept.set(token, { back: () => ((guide.text = text), null) })
    guide.text = r.text
    return { id: guide.id, token }
  }
  if (r.item?.startsWith('start-')) {
    const { item } = r,
      text = lists.get(item)
    kept.set(token, {
      back() {
        if (text === undefined) lists.delete(item)
        else lists.set(item, text)
        return null
      },
    })
    lists.set(item, r.text)
    return { id: item, token }
  }
  const ways = waysTo(r.place)
  const able = r.clients.filter((c) => ways[c].how !== 'none')
  if (!able.length) throw new AppError('memoryNoWay')
  for (const { with: owner } of able.map((c) => ways[c])) if (owner) able.push(owner)
  const same = old && said(old.text) === r.text.trim()
  const next: Note = {
    ...(old ?? { id: r.place + '.new' + made, name: 'new' + made, mine: true }),
    ...{ place: r.place, kind: r.kind, text: same ? old.text : r.text.trim() },
    title: old && r.title === said(titleOf(old)) ? old.title : r.title,
    clients: clients.filter((c) => able.includes(c)),
    search: r.search ?? old?.search,
    at: same && r.place === old.place ? old.at : Date.now(),
    reach: undefined,
    waits: able.some((c) => ways[c].how === 'later' && !old?.clients.includes(c)),
  }
  if (old && old.place !== r.place) next.id = r.place + '.' + next.name
  kept.set(token, { back: back(next.id) })
  notes = [...notes.filter((n) => n !== old), next]
  return { id: next.id, token }
}

type NoteRequest = Extract<TeamAsk, { op: 'teamMemory' }>['request']
/** What a member has noted for itself, and what its project shares. It is a part of the same memory. */
export function memberNotes(
  id: string,
  member: string,
  { op, id: item, title, text = '', search, token = '' }: NoteRequest,
): TeamNotes {
  const change = (next: (n: Note) => Note[], more: Note[] = []) => {
    const was = notes,
      token = 'kept-' + crypto.randomUUID()
    kept.set(token, { back: () => ((notes = was), null) })
    notes = [...more, ...notes.flatMap((n) => (n.id === item ? next(n) : [n]))]
    rev++
    return token
  }
  const at = Date.now(),
    named = title || undefined
  let done: string | undefined
  if (op === 'add') {
    const made = crypto.randomUUID(),
      name = ((title || text).toLowerCase().match(/[a-z0-9]+/g) ?? [made]).slice(0, 6).join('-')
    const own = { place: id, member, kind: 'feedback' as const, clients: everybody, mine: true }
    done = change((n) => [n], [{ id: made, name, title: named, text, at, ...own }])
  } else if (op === 'edit')
    done = change((n) => [{ ...n, title: named, text, search: search ?? n.search, at }])
  else if (op === 'share') done = change((n) => [{ ...n, member: undefined }])
  else if (op === 'delete') done = change(() => [])
  else if (op === 'undo') {
    kept.get(token)?.back()
    kept.delete(token)
    rev++
  }
  const list = place(id).filter((n) => n.member === member || (!n.member && !n.own && !n.by)),
    [own, all] = [list.filter((n) => n.member), list.filter((n) => !n.member)]
  return {
    shared: shared.has(id),
    token: done,
    notes: [...own, ...all].map((n) => ({
      ...{ id: n.id, own: !!n.member, title: said(titleOf(n)), text: said(n.text) },
      search: n.search,
    })),
  }
}
