import { z } from 'zod'
import type { Result } from './preview'

/** So much of a name or a note is compared. */
export const maxName = 200
const text = z.string().max(200)
const count = z.number().int().min(1).max(200)
/** Only in this project. Without it, in all of them. */
const project = z.string().min(1).max(100).optional()
/** The search of the app. `engines/find` answers, and nothing is changed or written down. */
export const FindAsk = z.discriminatedUnion('op', [
  /** Which of these names fit. Only the page knows them in the language of the user. */
  z
    .object({
      op: z.literal('findNames'),
      text,
      /** `note` stands beside the name, and `also` has other words for it that nobody sees. */
      names: z
        .array(
          z
            .object({ text: z.string(), note: z.string().optional(), also: z.string().optional() })
            .strict(),
        )
        .max(5000),
      count,
    })
    .strict(),
  /** Searchable facts and their owners on the Running map. Results index this snapshot only. */
  z
    .object({
      op: z.literal('findRunning'),
      text,
      nodes: z
        .array(
          z
            .object({
              fields: z.record(z.string(), z.string()),
              parents: z.array(z.number().int().min(0)).optional(),
            })
            .strict(),
        )
        .max(50000),
    })
    .strict(),
  /** Files by their name and folder. Without a word, those that were changed last. */
  z.object({ op: z.literal('findFiles'), text, project, count }).strict(),
  /** Files by their text. */
  z.object({ op: z.literal('findLines'), text, project, count }).strict(),
])
export type FindAsk = z.infer<typeof FindAsk>

/** Where the words of a search are in a text, as pairs of a start and an end. */
export type Marks = [number, number][]
/**
 * A `score` of 1 is a good hit, and more is even better. A `loose` one fits only when a letter of
 * the search is taken for a typo.
 */
type Fit = { score: number; loose?: boolean }
/** `at` is its place in the question. */
export type FoundName = Fit & { at: number; marks: Marks; note: Marks }
export type FoundFile = Fit &
  Pick<Result, 'path' | 'kind' | 'size' | 'at'> & {
    /** The project it belongs to. */
    project: string
    /** In its path. */
    marks: Marks
  }
export type MatchedFolder = Omit<FoundFile, 'kind'> & { kind: 'folder' }
/** `like` counts others with the same name except for a number, such as the pictures of a film. */
export type FoundFiles = {
  list: (FoundFile & { like: number })[]
  /** Independently ranked, so a matching folder remains visible among its files. */
  folders?: { list: MatchedFolder[]; total: number }
  total: number
  /** Some projects are read for the first time right now, so there can be more in a moment. */
  reading: boolean
}
/** `count` is how many of its lines have the words, and `places` are the best of them. */
export type FoundText = FoundFile & {
  count: number
  places: { line: number; text: string; marks: Marks }[]
}
export type FoundLines = {
  list: FoundText[]
  total: number
  reading: boolean
  /** Not everything was looked through. */
  cut: boolean
}
