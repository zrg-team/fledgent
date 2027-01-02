import type {
  FileMarks,
  Guides,
  LiveBuilds,
  LiveSource,
  LiveUsual,
  Machine,
  Market,
  MemoryHome,
  MemoryPage,
  MemoryTidy,
  Nearby,
  Results,
  StorageParts,
  StorageTotals,
  StoredPage,
  SyncLook,
  TeamSessions,
  Usage,
  WorkKind,
  WorkList,
} from '@fledgent/contracts'
import { startTransition, useCallback, useEffect, useState } from 'react'
import { soften } from '../../components/Soft'
import { together } from '../../features/memory/model'
import { share } from '../share'
import { able, read, remove, removeOld, write } from './disk'

/**
 * The last answers to slow questions. A page shows them at once and asks all the same. What is new in the
 * answer then takes the place of what was there, see `components/Soft.tsx`.
 */
export type Answers = {
  usage: Usage
  machine: Machine
  /** The sizes of all sessions, and of what the clients keep besides them. */
  totals: StorageTotals
  parts: StorageParts
  /** The sessions that are over: the newest, the largest, and the newest of each member of the team. */
  sessions: StoredPage
  largest: StoredPage
  team: TeamSessions
  home: MemoryHome
  place: MemoryPage
  tidy: MemoryTidy
  results: Results
  /** The pictures, videos or texts of a project, whatever its type says. */
  works: { kind: WorkKind; list: WorkList }
  sync: SyncLook
  nearby: Nearby[]
  usual: LiveUsual
  marks: FileMarks
  market: Market
  guides: Guides
  source: LiveSource
  builds: LiveBuilds
}
type Kind = keyof Answers

/** More memories than this take longer to read from here than from their own program. */
const many = 4000
const whole = <T>(answer: T) => answer
/**
 * What the next start has, too. Nothing in it is about what runs right now, or a page would show work
 * that has ended long ago. The other answers are quick, or nobody was told that they are stored, so they
 * are only kept until the window closes.
 */
const lasting: { [K in Kind]?: (answer: Answers[K]) => Partial<Answers[K]> | undefined } = {
  ...{ usage: whole, machine: whole, totals: whole, parts: whole },
  ...{ sessions: whole, largest: whole, team: whole },
  home: whole,
  place: (page) => (page.list.length > many ? undefined : page),
  // Without its mark, the whole answer comes the next time.
  tidy: (tidy) => ({ ...tidy, rev: '', run: null }),
  results: ({ run: _, ...results }) => results,
  ...{ works: whole, sync: whole, nearby: whole, usual: whole, marks: whole, market: whole },
}
/** These have the words of a memory or a session that somebody can delete. */
const memories: Kind[] = ['home', 'place', 'tidy']
const sessions: Kind[] = ['sessions', 'largest', 'team']

/** So many answers with a `part` stay. There can be one for each session and each search. */
const parts = 60
/** What changes again and again is written together. */
const pause = 2000

type Entry = { value: unknown; turn: number }
const known = new Map<string, Entry>()
/** `soft`: something else was there before. */
type Tell = (soft: boolean) => void
const listeners = new Map<string, Set<Tell>>()
/** Grows with each answer. What a page has found here is from before its own question. */
let turn = 0

const keyOf = (kind: Kind, about: string, part = '') => `${about}\n${kind}\n${part}`
const kindIn = (key: string) => key.split('\n', 2)[1] as Kind
const aboutIn = (key: string) => key.split('\n', 1)[0]!

function put(key: string, value: unknown, now: number) {
  const before = known.get(key)
  // The one that was used last is the last to go.
  known.delete(key)
  known.set(key, { value, turn: now })
  for (const tell of listeners.get(key) ?? []) tell(!!before && before.value !== value)
}

/* The storage of the browser */

const reading = new Set<string>()
/**
 * Brings what the last start knew about a project, or with '' about the computer. As soon as somebody
 * points at a project, its pages are there with the first picture.
 */
export function fetchKept(about: string) {
  if (!able || reading.has(about)) return
  reading.add(about)
  read(about + '\n').then(
    // An answer can have been quicker.
    (rows) => rows.forEach(([key, value]) => known.has(key) || put(key, value, 0)),
    () => {},
  )
}

/** What is written next, and what was written last, so that the same is not written twice. */
const waiting = new Map<string, unknown>(),
  written = new Map<string, unknown>()
let timer = 0
function save(key: string, value: unknown) {
  const shorten = lasting[kindIn(key)] as ((answer: unknown) => unknown) | undefined
  if (!able || !shorten || !key.endsWith('\n') || written.get(key) === value) return
  written.set(key, value)
  waiting.set(key, shorten(value))
  timer ||= window.setTimeout(() => {
    timer = 0
    const all = new Map(waiting)
    waiting.clear()
    // Without it, the next start waits for the answer.
    write(all).catch(() => {})
  }, pause)
}
function forget(fits: (key: string) => boolean) {
  for (const all of [waiting, written]) for (const key of all.keys()) if (fits(key)) all.delete(key)
  // What is on the screen is asked for again anyway.
  for (const key of known.keys()) if (fits(key) && !listeners.has(key)) known.delete(key)
  if (able) remove(fits).catch(() => {})
}
/** What somebody has deleted must not stay here. The next answers are kept again. */
export function forgetAfter(op: string, id?: string) {
  const about = (kinds: Kind[]) => forget((key) => kinds.includes(kindIn(key)))
  if (op === 'removeAgent') forget((key) => aboutIn(key) === id)
  else if (op.startsWith('memory')) about(memories)
  else if (op === 'storageChange' || op === 'storageClean') about(sessions)
}
/** Takes away what is about projects that are gone, and what nobody has looked at for long. */
export function sortOut(projects: string[]) {
  if (!able) return
  // The memories of all projects together have a name of their own.
  const here = new Set(['', together, ...projects])
  removeOld()
    .then(() => remove((key) => !here.has(aboutIn(key))))
    .catch(() => {})
}

/* What the pages use */

/** The last answer. `part` says which one it is, when there are several for a project. */
export const latest = <K extends Kind>(kind: K, about: string, part?: string) =>
  known.get(keyOf(kind, about, part))?.value as Answers[K] | undefined

export function keep<K extends Kind>(kind: K, about: string, next: Answers[K], part?: string) {
  const key = keyOf(kind, about, part),
    value = share(known.get(key)?.value, next)
  put(key, value, ++turn)
  save(key, value)
  if (!part) return
  const others = [...known.keys()].filter((k) => !k.endsWith('\n') && !listeners.has(k))
  for (const old of others.slice(0, Math.max(0, others.length - parts))) known.delete(old)
}

export type Kept<T> = {
  value: T | undefined
  /** It is from before this page has asked. */
  old: boolean
  keep: (next: T) => void
}
/**
 * The last answer about a project, or with '' about the computer, and how the next one is kept. While
 * `about` is undefined there is nothing. An answer comes in beside what the user does.
 */
export function useKept<K extends Kind>(
  kind: K,
  about: string | undefined,
  part = '',
): Kept<Answers[K]> {
  const key = about === undefined ? '' : keyOf(kind, about, part)
  const now = (since = turn) => {
    const entry = known.get(key)
    return { key, since, value: entry?.value, old: !!entry && entry.turn <= since }
  }
  const [state, set] = useState(() => now())
  // Another project has its own answer, and the first picture of it already shows that.
  const { value, old } = state.key === key ? state : now()
  useEffect(() => {
    if (about === undefined) return
    const began = turn
    const look = (soft = false) =>
      startTransition(() => {
        set((last) => {
          const next = now(last.key === key ? last.since : began)
          // Most answers say the same again, and nothing has to be drawn for them.
          return last.key === key && last.value === next.value && last.old === next.old ? last : next
        })
        if (soft) soften()
      })
    const all = listeners.get(key) ?? new Set()
    listeners.set(key, all.add(look))
    // Something can have come since the first picture.
    look()
    fetchKept(about)
    return () => {
      all.delete(look)
      if (!all.size) listeners.delete(key)
    }
  }, [key])
  return {
    value: value as Answers[K] | undefined,
    old,
    keep: useCallback((next) => about !== undefined && keep(kind, about, next, part), [key]),
  }
}
