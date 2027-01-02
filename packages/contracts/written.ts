/** Why a file of a project is not as Fledgent has written it. See `Why` in `engines/files`. */
export const fileReasons = [
  'changed',
  'missing',
  'away',
  'added',
  'both',
  'long',
  'many',
  'differs',
  'value',
  'link',
  'large',
  'notText',
  'marks',
  'json',
  'head',
  'name',
  'twice',
  'empty',
  'newer',
  'folder',
  'held',
  'denied',
  'full',
  'busy',
  'key',
  'open',
  'other',
] as const
export type FileReason = (typeof fileReasons)[number]
export type FileDifference = {
  /** From the folder of the files. Empty for the folder itself. */
  file: string
  /** The first line is 1, and 0 means the whole file. */
  line: number
  why: FileReason
}
/** A file that somebody and the app have changed at the same time. Both texts are in it. */
export type FileClash = {
  file: string
  /** `part` is `rule`, `text`, `description`, `head` or a field of `project.json`. */
  parts: { part: string; before: string | null; ours: string; theirs: string }[]
  oursAt: number
  theirsAt: number
}
/** In the project for everybody, in the project without source control, or in the data of Fledgent. */
export const filePlaces = ['project', 'ignored', 'managed'] as const
export type FilePlace = (typeof filePlaces)[number]
/** What a move to another place would do. Nothing has changed yet. */
export type FilePlan = {
  folder: string
  files: string[]
  /** Files that are in the new place already and say something else. */
  there: string[]
  /** Keys in files that others would see. `hint` has only the first letters. */
  keys: { file: string; line: number; hint: string; id: string }[]
  /** See `Seen` in `engines/app/src/control`. */
  controls: { name: string; title: string; state: string; file?: string }[]
  /** How many rules and skills stay here, because nobody has shared them yet. */
  learned: number
}
/** The files of a project, and what somebody has to look at. The database has a copy of them. */
export type WrittenFiles = {
  /** A version before the files could move does not say it. */
  files?: FilePlace
  folder: string
  differences: FileDifference[]
  both?: FileClash[]
  /** What Fledgent has learned and only this computer has: a rule, or the name of a skill. */
  learned?: { file: string; text: string }[]
}
/**
 * `restore` gives a broken file the last good text, and puts the other one aside. `decide` leaves one
 * text where both have changed one: in `files`, or in all of them.
 */
export type WrittenAsk = { op: 'written'; id: string } & (
  | { act?: 'restore' | 'folder' }
  | { act: 'decide'; keep: 'newer' | 'file' | 'app'; files?: string[] }
  | { act: 'plan'; to: FilePlace }
  /** Gives others what was learned: everything, or these files, rules and skills. */
  | { act: 'share'; files?: string[] }
  | {
      act: 'move'
      to: FilePlace
      /** The names of the source controls whose rule can count for more than this project. */
      agreed?: string[]
      /** What only looks like a key: each `id` of the plan. */
      noKeys?: string[]
      /** Files that are there already are used too. */
      join?: boolean
    }
)
