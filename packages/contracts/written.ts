/** Why a file of a project is not as Fledgent has written it. See `Why` in `engines/files`. */
export const fileReasons = [
  'changed',
  'missing',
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
/** The files of a project, and what somebody has to look at. The database has a copy of them. */
export type WrittenFiles = { folder: string; differences: FileDifference[]; both?: FileClash[] }
/**
 * `restore` gives a broken file the last good text, and puts the other one aside. `decide` leaves one
 * text where both have changed one: in `files`, or in all of them.
 */
export type WrittenAsk = { op: 'written'; id: string } & (
  | { act?: 'restore' | 'folder' }
  | { act: 'decide'; keep: 'newer' | 'file' | 'app'; files?: string[] }
)
