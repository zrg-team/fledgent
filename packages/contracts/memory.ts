import { z } from 'zod'
import { Client, clients } from './clients'
import type { Marks } from './find'
import type { StoredSession } from './storage'
import { TidyAsk, tidyRequests, type MemoryTidy } from './tidy'

/**
 * What a memory is about. These are the kinds of Claude Code: the user, how to work, facts about the
 * project, and where to find something.
 */
export const memoryKinds = ['user', 'feedback', 'project', 'reference'] as const
/** `session` is what a client wrote about one session. Nobody adds one by hand. */
export const MemoryKind = z.enum([...memoryKinds, 'session'])
export type MemoryKind = z.infer<typeof MemoryKind>

/** One fact. Sessions start with many of them, so a long one costs every time. */
export const maxMemory = 8000
/** Other words that a note is found by. */
export const maxSearchWords = 600
/** A whole file with instructions. */
export const maxMemoryFile = 100000
/** Each session of a project starts with all of these, and a command line has an end. */
export const maxTold = 40
export const maxToldText = 2000

/**
 * A memory that Fledgent tells the sessions of a project itself, because their client has no place
 * for it. OpenCode never has one, and the others only when their memory is on.
 */
export const ToldMemory = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/),
  title: z.string().max(200).optional(),
  text: z.string().min(1).max(maxToldText),
  kind: MemoryKind,
  clients: z.array(Client).min(1).max(clients.length),
  at: z.number(),
})
export type ToldMemory = z.infer<typeof ToldMemory>

/** Names a memory, a place or a file. It is never used as a path. */
const name = z.string().min(1).max(200)
/** The answer is null when everything is still as this says. */
const rev = z.string().max(40).optional()
export const MemoryAsk = z.discriminatedUnion('op', [
  /** All places where something is remembered, and what is new. */
  z.object({ op: z.literal('memoryHome'), rev }).strict(),
  /** Everything in one place: `all`, a project, or a folder without one. Without a place, all of it. */
  z.object({ op: z.literal('memoryPlace'), place: name.optional(), rev }).strict(),
  z
    .object({
      op: z.literal('memoryFind'),
      text: z.string().max(200),
      count: z.number().int().min(1).max(200),
      /** Only in this place. */
      place: name.optional(),
    })
    .strict(),
  /** How sessions use the memories of one place, or those of all. */
  z.object({ op: z.literal('memoryUses'), place: name.optional(), rev }).strict(),
  /** One memory or one file with all of its text. */
  z.object({ op: z.literal('memoryRead'), item: name }).strict(),
  /** The session that a memory comes from. */
  z.object({ op: z.literal('memorySession'), client: Client, key: name }).strict(),
  TidyAsk,
])
export type MemoryAsk = z.infer<typeof MemoryAsk>

export const memoryRequests = [
  z
    .object({
      op: z.literal('memorySave'),
      /** The one to change. Without it, it is new. */
      item: name.optional(),
      /** The version that the user saw. A newer one is not overwritten. */
      seen: name.optional(),
      place: name,
      kind: MemoryKind,
      /** Made from the text when there is none. */
      title: z.string().trim().max(200).optional(),
      text: z.string().max(maxMemoryFile),
      /** Other words that it is found by, with commas between them. Without it they stay as they are. */
      search: z.string().max(maxSearchWords).optional(),
      /** Everyone who has to know it afterwards. */
      clients: z.array(Client).max(clients.length),
    })
    .strict(),
  z.object({ op: z.literal('memoryRemove'), item: name, seen: name.optional() }).strict(),
  /** Takes a change or a removal back, or several, beginning with the last one. */
  z
    .object({
      op: z.literal('memoryRestore'),
      token: z.union([name, z.array(name).min(1).max(300)]),
    })
    .strict(),
  /** Turns the memory of a client on or off, with its own command. */
  z.object({ op: z.literal('memorySwitch'), client: Client, on: z.boolean() }).strict(),
  ...tidyRequests,
] as const

/** How a memory is stored. */
export type MemoryHow =
  /** A note of Claude Code about a project, or the list of them. */
  | 'note'
  | 'index'
  /** A file that Claude Code reads in every project. */
  | 'rule'
  /** What a sub-agent of Claude Code noted. */
  | 'helper'
  /** An entry in an AGENTS.md or CLAUDE.md for all projects, or the whole file. */
  | 'entry'
  | 'file'
  /** Fledgent tells it to the sessions that it starts. */
  | 'told'
  /** A note that Codex works into its memory later. */
  | 'later'
  /** What Codex wrote itself: about the user, a kind of work or a session, and steps it learned. */
  | 'profile'
  | 'handbook'
  | 'recap'
  | 'skill'

/** The same text in several files of one place is one memory. */
export type Memory = {
  id: string
  place: string
  kind: MemoryKind
  title: string
  /** What it is about, or the start of its text. */
  text: string
  at: number
  /** Who knows it. */
  clients: Client[]
  /** The client that wrote it. Missing when the user did. */
  from?: Client
  hows: MemoryHow[]
  /** Its client writes some of them again by itself, so they cannot be changed. */
  edits: boolean
  /** Whether a session of its client starts with its title, only gets to it, or never finds it. */
  reach?: 'start' | 'linked' | 'lost'
  /** It only counts for files like these. */
  paths?: string[]
  /** Only sessions of this project member receive the note. */
  member?: string
  /** The sub-agent that it belongs to. */
  by?: string
  /** The user has added it here. */
  mine?: true
  /** Its client has not worked it in yet. */
  waits?: true
}
export type MemoryPlace = {
  /** `all`, the ID of a project, or a name for a folder. */
  id: string
  agent: string | null
  /** Null when nobody knows any more which folder it was. */
  folder: string | null
  /** Then the folder that it was in, when at least that is still there. */
  near: string | null
  name: string
  /** The folder is still there. */
  there: boolean
  count: number
  kinds: Partial<Record<MemoryKind, number>>
  clients: Partial<Record<Client, number>>
  at: number
  /** How many are new or changed in the last seven days. */
  week: number
  /** The most connected ones, and pairs of them that are connected, for a small picture. */
  dots: MemoryKind[]
  wires: [number, number][]
}
/** What one client remembers on this computer. */
export type MemoryKeeper = {
  client: Client
  /** It writes memories by itself. */
  on: boolean
  dir: string
  there: boolean
  count: number
  places: number
  bytes: number
  at: number
  waits: number
}
export type MemoryHome = {
  rev: string
  total: number
  clients: MemoryKeeper[]
  all: MemoryPlace
  places: MemoryPlace[]
  latest: Memory[]
}
/** How a new memory in this place reaches a client. */
export type MemoryWay = {
  /** `shared` is an entry in a file of another client. */
  how: 'note' | 'rule' | 'entry' | 'shared' | 'later' | 'told' | 'none'
  file: string
  /** Whose file that is. This client then knows it too. */
  with?: Client
}
/** The list of notes that sessions of a client start with, and how much of it is read. */
export type MemoryStart = {
  id: string
  client: Client
  file: string
  lines: number
  bytes: number
  maxLines: number
  maxBytes: number
}
export type MemoryFile = {
  id: string
  file: string
  clients: Client[]
  bytes: number
  there: boolean
  text: string
}
export type MemoryGone = Pick<Memory, 'place' | 'kind' | 'title' | 'text' | 'clients' | 'at'> & {
  token: string
}
/** What all places have together is one list too. The rest is then about `all`. */
export type MemoryPage = {
  rev: string
  place: MemoryPlace
  list: Memory[]
  /** Pairs of memories in the list, of which the first names the second. */
  links: [number, number][]
  ways: Record<Client, MemoryWay>
  start: MemoryStart | null
  /** The files with instructions for all projects. */
  files: MemoryFile[]
  gone: MemoryGone[]
  /** How many more count for all projects. */
  all: number
}
/** `name` is what stands in the text of the other one. */
export type MemoryNear = Pick<Memory, 'id' | 'title' | 'kind'> & { name: string }
export type MemoryFull = {
  /** Null for a whole file. */
  card: Memory | null
  /** Where it counts, and how another client would get it there. */
  place: MemoryPlace | null
  ways: Partial<Record<Client, MemoryWay>>
  /** Where a whole file is. */
  file: string | null
  /** How much of it a session starts with, for a list of notes. */
  start: MemoryStart | null
  /** The file in which the text stands among others, so it is changed as a whole. */
  whole: string | null
  text: string
  /** Other words that it is found by. Null where there is no place for them. */
  search: string | null
  seen: string
  copies: { how: MemoryHow; clients: Client[]; file: string; at: number; waits: boolean }[]
  links: MemoryNear[]
  back: MemoryNear[]
  /** Names in the text that no memory has. */
  missing: string[]
  session: [Client, string] | null
}
export type MemoryHit = Memory & {
  /** What of it says most about the words. */
  part: string
  /** Where the words are in its title and in this part. */
  marks: Marks
  partMarks: Marks
  /** It has only some of the words, or other forms of them. */
  near?: true
}
export type MemoryHits = {
  /** So many have all of the words. */
  total: number
  list: MemoryHit[]
}
/** How sessions have used one memory. Times are null as long as it has not happened. */
export type MemoryUse = {
  id: string
  /** Other notes name it so. Null for one that nobody can link to. */
  name: string | null
  /** How many times it was opened, and in how many sessions. */
  reads: number
  sessions: number
  /** How many times it was changed after it was there. */
  writes: number
  /** The last time that it was opened, and that it was changed. */
  at: number | null
  changed: number | null
  /** When a session wrote it. Null when nobody knows. */
  born: number | null
  /** From 0 to 1, which the most used one has. */
  weight: number
  /** Those with the same number are used together. The largest circle is 0. */
  circle: number | null
  /** How many times each client has opened it. */
  clients: Partial<Record<Client, number>>
}
/** Memories that are not in the list were never used. */
export type MemoryUses = {
  rev: string
  /** How much of the logs is read by now, in percent. Null when it is all of them. */
  reading: number | null
  /** The first time that is known. */
  since: number | null
  sessions: number
  list: MemoryUse[]
  /** Two that are used together, by their places in the list. Then how much they belong together, from 0
   * to 1, and how many sessions have used both. */
  ties: [number, number, number, number][]
  /** When something was used, and what was opened and changed then. The oldest first. */
  moments: [number, number[], number[]][]
}
export type MemoryReply =
  | MemoryUses
  | MemoryHome
  | MemoryPage
  | MemoryHits
  | MemoryFull
  | MemoryTidy
  | StoredSession
  | null
/** `token` takes the change back. */
export type MemoryDone = {
  id: string | null
  token: string | null
  /** The same for several changes at once, in the order in which they were made. */
  tokens?: string[]
  /** How much a look has found, or that the user has ended it. */
  found?: number
  /** So many were made at once, because it works by itself there. `found` is what waits for the user. */
  made?: number
  /** So many memories were not compared, because their question had no answer. */
  missed?: number
  stopped?: true
}
