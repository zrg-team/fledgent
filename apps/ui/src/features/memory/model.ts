import {
  clientFacts,
  clients,
  each,
  type Client,
  type Memory,
  type MemoryKind,
  type MemoryPage,
  type MemoryPlace,
  type MemoryWay,
  type Snapshot,
} from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import { names, namesOf } from '../../lib/clients'
import { lastPart } from '../../lib/paths'

/** The place for everything that counts in all projects. */
export const everywhere = 'all'
/** Not a place: what is remembered in all of them, as one list. */
export const together = '*'
export const isEverywhere = (id: string) => id === everywhere

/** What is open to the right of the page. */
export type Opened =
  /** `from` is the suggestion that led here. */
  | { kind: 'memory'; id: string; from?: string }
  | { kind: 'file'; id: string }
  | { kind: 'keeper'; client: Client }
  | { kind: 'guide'; path: string }
  | { kind: 'own' }
  /** What can be better. `at` is the suggestion to come back to. */
  | { kind: 'tidy'; at?: string }

/** A project has the name that the user gave it, and any other folder its own. */
export function placeName(p: Pick<MemoryPlace, 'id' | 'agent' | 'name'>, db: Snapshot, t: Translator) {
  if (isEverywhere(p.id)) return t('memory.global')
  return db.agents.find((a) => a.id === p.agent)?.name ?? p.name
}
/** The same for a memory, which only knows the ID of its place. */
export const placeOf = (id: string, places: MemoryPlace[] | undefined, db: Snapshot, t: Translator) => {
  const place = places?.find((p) => p.id === id)
  return placeName(place ?? { id, agent: id, name: '' }, db, t)
}

/** The folder of a place, or what is known about one that is gone. `short` cuts long paths. */
export function folderOf(p: MemoryPlace, t: Translator, short = (path: string) => path) {
  if (isEverywhere(p.id)) return t('memory.allAbout')
  if (p.folder) return short(p.folder)
  return p.near ? t('memory.wasIn', { folder: short(p.near) }) : t('memory.unknownFolder')
}

/** How each client gets something in a place. */
export type Ways = Partial<Record<Client, MemoryWay>>
/** Those who can know something in this place. Before that is known, everybody on this computer. */
export const able = (here: readonly Client[], ways: Ways | undefined) =>
  here.filter((c) => !ways || (ways[c]?.how ?? 'none') !== 'none')
/** Who of these reads a file of this client here. What one of them knows, the other then knows too. */
export const readerOf = (c: Client, ways: Ways | undefined, chosen: readonly Client[]) =>
  chosen.find((x) => ways?.[x]?.with === c || sameNote(ways, x, c))
/** Clients that share one memory read the same note. */
function sameNote(ways: Ways | undefined, a: Client, b: Client) {
  const [one, other] = [ways?.[a], ways?.[b]]
  return a !== b && one?.how === 'note' && other?.how === 'note' && one.file === other.file
}
/** How something in a place gets to a client. */
export const wayText = (t: Translator, { how, file, with: owner }: MemoryWay) =>
  t(`memory.way_${how}`, { file: lastPart(file), client: owner ? names[owner] : '' })

/** The clients in the order in which they are shown everywhere. */
export const inOrder = (list: readonly Client[]) => clients.filter((c) => list.includes(c))
/** Those on this computer, and those whose memories stay when their program is gone. */
export const keepersOf = (here: readonly Client[], count: Record<Client, number>) =>
  clients.filter((c) => here.includes(c) || count[c] > 0)

/** Most short memories have no title of their own, only the start of their text. */
export function isStart(title: string, text: string) {
  const words = (s: string) =>
    s
      .replace(/[*`_#>]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
  return words(text).startsWith(words(title.replace(/…$/, '')))
}

/** A title that is only the first words of a long sentence. */
export const isCut = (title: string, text: string) => title.endsWith('…') && isStart(title, text)

/** What a text says after its title: without the heading or the first sentence that is the title already. */
export function below(title: string, text: string) {
  const [, head, rest] = /^\s*#{1,6}[ \t]+(.+)\n\s*(\S[^]*)$/.exec(text) ?? []
  if (head && rest && isStart(title, head)) return rest
  if (isCut(title, text) || !text.startsWith(title)) return text
  // Only a whole sentence or a whole line can be left out.
  const after = text.slice(title.length),
    end = (/[.!?。]$/.test(title) ? /^\s+/ : /^(?:[.!?。:]+(?=\s|$)|[ \t]*(?=\n|$))\s*/).exec(after)
  return end ? after.slice(end[0].length) : text
}
/** The same in one line. A title that was cut goes on there. */
export function goesOn(title: string, text: string) {
  const start = title.replace(/…$/, '').trimEnd()
  if (title !== start && text.startsWith(start)) return '…' + text.slice(start.length)
  return below(title, text)
}

/** What was written or changed in the last seven days is new. */
const week = 7 * 86400000
export const isNew = (m: Pick<Memory, 'at'>) => Date.now() - m.at < week
/** Sessions that start with a list of notes do not find it. */
export const isLost = (m: Pick<Memory, 'reach'>) => m.reach === 'lost'
export const lostTip = (t: Translator, fmt: Format, of: readonly Client[] = clients) =>
  t('memory.lostTip', { client: fmt.list(namesOf(of.filter((c) => clientFacts[c].memory.list))) })
/** Who works in later what somebody adds or corrects. */
export const later = (of: readonly Client[]) => of.filter((c) => clientFacts[c].memory.later)

/** What a list shows. An empty choice leaves all of them. */
export type Choice = {
  sort: 'all' | 'new' | 'check'
  kind: MemoryKind | ''
  place: string
  client: Client | ''
  /** A member of the team, or `everyone`. */
  member: string
}
export const everything: Choice = { sort: 'all', kind: '', place: '', client: '', member: '' }
/** Whose memory it is: that of a member, or the one of the project, which everyone reads. */
export const everyone = 'everyone'
export const ownerOf = (m: Pick<Memory, 'member'>) => m.member ?? everyone
/** What one member remembers, and what it leads to in the memory of the project. */
export function ofMember({ list, links }: Pick<MemoryPage, 'list' | 'links'>, member: string) {
  const own = new Set(list.flatMap((m, i) => (m.member === member ? [i] : []))),
    near = new Set(links.flatMap(([from, to]) => (own.has(from) ? [to] : [])))
  const at = new Map(
    [...list.keys()].filter((i) => own.has(i) || near.has(i)).map((i, place) => [i, place]),
  )
  return {
    list: [...at.keys()].map((i) => list[i]!),
    links: links.flatMap(([a, b]): [number, number][] =>
      at.has(a) && at.has(b) ? [[at.get(a)!, at.get(b)!]] : [],
    ),
  }
}
export const sorts = { all: () => true, new: isNew, check: isLost }
export const fits = (m: Memory, { sort, kind, place, client, member }: Choice) =>
  (!kind || m.kind === kind) &&
  (!place || m.place === place) &&
  (!client || m.clients.includes(client)) &&
  (!member || ownerOf(m) === member) &&
  sorts[sort](m)

/** Who else gets it: one that reads the same file knows it, too. */
export const reached = (ways: Ways | undefined, chosen: readonly Client[]) =>
  clients.filter((c) => chosen.includes(c) || readerOf(c, ways, chosen))

/** How many each client knows. */
export function countBy(list: readonly Memory[]) {
  const count = each(() => 0)
  for (const m of list) for (const c of m.clients) count[c]++
  return count
}
