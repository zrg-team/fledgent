import { z } from 'zod'
import type { Text } from '@fledgent/i18n'
import { Client } from './clients'

/** Names a place or a change. It is never used as a path. */
const name = z.string().min(1).max(200)
/** The user has to be able to read the reasons, so the client writes them in this language. */
const language = z.string().min(1).max(40)

/** What can be better in one place or in all of them. Null when it is still as `rev` says. */
export const TidyAsk = z
  .object({ op: z.literal('memoryTidy'), place: name.optional(), rev: z.string().max(80).optional() })
  .strict()

export const tidyRequests = [
  /** Has a client compare the memories of one place, or of every place with something new. */
  z
    .object({
      op: z.literal('memoryLook'),
      place: name.optional(),
      /** Without one, the client that has written most of them. */
      client: Client.optional(),
      language,
      /** Only the memories that the last look has left out, because it got no answer about them. */
      missed: z.boolean().optional(),
      /** Compares nothing. Memories without words for the search get some. */
      words: z.boolean().optional(),
    })
    .strict(),
  /** Ends it. What was found before stays. */
  z.object({ op: z.literal('memoryStop') }).strict(),
  /** Makes one change, or all in this place that are safe. */
  z
    .object({
      op: z.literal('memoryApply'),
      place: name,
      change: name.optional(),
      /** The place of the memory that is right, when those of the change disagree. */
      right: z.number().int().min(0).max(50).optional(),
    })
    .strict(),
  /** It stays as it is, and nobody proposes the same again. `back` shows the proposal again. */
  z
    .object({
      op: z.literal('memoryLeave'),
      place: name,
      change: name,
      back: z.boolean().optional(),
    })
    .strict(),
  /** Whether the app looks by itself from now on, in one place or in all of them. */
  z
    .object({
      op: z.literal('memoryAuto'),
      place: name.optional(),
      on: z.boolean(),
      /** Null is the client that has written most of them. Without it, that stays as it was. */
      client: Client.nullable().optional(),
      language,
    })
    .strict(),
] as const

export type TidyKind =
  /** Several memories say the same. */
  | 'merge'
  /** A newer memory made a part of it wrong. */
  | 'update'
  /** Two of them contradict each other, and only the user knows which one is right. */
  | 'conflict'
  /** Nothing leads to a note. */
  | 'list'
  /** A line of the list leads to nothing. */
  | 'line'
  /** The same note is in two files. */
  | 'twice'
  /** A search finds these only by the words that they have. They get others that somebody could type. */
  | 'words'
/**
 * What becomes of a change where the user has turned it on. `ask`: only the user can decide it.
 * `leave`: it would cost something, or goes against the newer memory, so everything stays as it is.
 */
export type TidyFate = 'ask' | 'make' | 'leave'
export type TidySide = { id: string; title: string; seen: string }
/** Something that a memory says before or after a change. */
export type TidyFact = {
  /** Which of the memories of this change says it now. */
  note?: number
  part: 'title' | 'line' | 'about' | 'text' | 'file' | 'search'
  text: string
  /** It would get lost, or nothing proves it. */
  doubt?: true
}
export type TidyChange = {
  id: string
  kind: TidyKind
  /** The first one stays. */
  notes: TidySide[]
  new?: { head: { title?: string; line?: string; about?: string }; text: string }
  /** The client wrote these two. They are empty for what needs no client. */
  summary: string
  reason: string
  gone: TidyFact[]
  /** For `words` there is one for each memory, in the same order. */
  added: TidyFact[]
  proof: (TidySide & { quote: string })[]
  /** Somebody has compared both versions. */
  checked: boolean
  /** Nothing gets lost, and everything new is proven. */
  safe: boolean
  fate: TidyFate
  /** Which of those that disagree can be chosen as the right one. The others then say the same. */
  picks?: number[]
}
export type TidyDone = {
  /** Takes it back. */
  token: string
  kind: TidyKind
  /** The memory that stayed. */
  id: string | null
  title: string
  /** How many went. */
  less: number
  summary: string
  /** Fledgent has made it by itself. */
  auto: boolean
  at: number
  /** It was made although not everything in it is proven. */
  guess?: true
  /** What has changed and why. Empty for what was made before this was kept. */
  reason: string
  gone: TidyFact[]
  added: TidyFact[]
  proof: (TidySide & { quote: string })[]
  /** So many memories have got search words. `notes` and `added` are the first few of them. */
  count?: number
  notes?: TidySide[]
}
/** So many memories, and about so much it takes to ask about them. */
export type TidyEffort = { notes: number; questions: number; tokens: number }
export type TidyPlace = {
  id: string
  /** The last look. 0 is never. */
  at: number
  /** How many can be compared, and how many of them are new since. */
  notes: number
  fresh: number
  /** How many the last look has left out, because it got no answer about them. They are not in `fresh`. */
  missed: number
  /** How many belong to a client that keeps them in order itself. They are not compared. */
  theirs: Partial<Record<Client, number>>
  /** About so much one look takes. */
  questions: number
  tokens: number
  /** Whose memories these are. The first one is asked when the user chooses nobody. */
  clients: Client[]
  /** Those without search words about which nobody was asked yet. */
  words: TidyEffort
  changes: TidyChange[]
  done: TidyDone[]
}
/** The look that runs now. */
export type TidyRun = {
  /** The run that asks a client right now, as it is in Terminals. */
  id?: string
  place: string | null
  client: Client
  auto: boolean
  since: number
  step: number
  steps: number
  /** How often the open questions were asked before, without an answer. */
  again?: number
}
export type MemoryTidy = {
  rev: string
  /** Whether it works by itself in this place, or in all without a choice of their own. */
  auto: boolean
  /** Who is asked then. */
  client: Client | null
  /** Where it is the other way round. Empty when it is about one place. */
  except: string[]
  places: TidyPlace[]
  run: TidyRun | null
  /** Why it did not work the last time that it wanted to look by itself. */
  problem: Text | null
}
/** What Fledgent has just improved by itself. Without a place it was in several of them. */
export type Tidied = { at: number; place: string | null; count: number }
