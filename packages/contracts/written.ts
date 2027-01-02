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
/** The files of a project beside the database, which still counts. */
export type WrittenFiles = { folder: string; differences: FileDifference[] }
/** `restore` writes the text of Fledgent again and puts the other one aside. */
export type WrittenAsk = { op: 'written'; id: string; act?: 'restore' | 'folder' }
