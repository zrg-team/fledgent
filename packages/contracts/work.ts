import { z } from 'zod'

/** The files that somebody can work on one by one, with their versions. */
export const workKinds = ['picture', 'video', 'text'] as const
export type WorkKind = (typeof workKinds)[number]

/** Below the project, with `/` on every system. */
const path = z.string().min(1).max(1024)
/** What a file was when somebody looked at it: its time and its size. */
const stamp = z.string().regex(/^\d{1,16}-\d{1,16}$/)
const part = z.number().min(0).max(1)
const second = z.number().min(0).max(1e6)
const letter = z.number().int().min(0).max(1e9)

/**
 * A place in a version that a request is about. A point is a part of the width and the height, so it
 * stays where it is at every size. Times are seconds. Letters are counted as JavaScript does, in the
 * text as `previewRead` gives it, so the same sentence further down is another place.
 */
export const WorkPlace = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('point'), x: part, y: part }).strict(),
  z
    .object({
      kind: z.literal('time'),
      from: second,
      to: second.optional(),
      /** What the page calls it, such as the name of a shot. */
      name: z.string().trim().min(1).max(120).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('text'),
      start: letter,
      end: letter,
      text: z.string().min(1).max(4000),
    })
    .strict(),
])
export type WorkPlace = z.infer<typeof WorkPlace>

/** What a message of the chat beside the work is about. The app checks it against the file. */
export const WorkContext = z
  .object({
    /** The work that all its versions belong to, see `WorkItem`. */
    item: path,
    file: path,
    stamp,
    place: WorkPlace.optional(),
  })
  .strict()
export type WorkContext = z.infer<typeof WorkContext>

/** The same as it is kept with the message. */
export type WorkAbout = WorkContext & {
  kind: WorkKind
  /** Where a changed version was asked for, so that the one above stays as it is. */
  next: string
  /** A private copy of the file as it was. There is none of a very large one. */
  kept?: boolean
}

/** So many works can be approved in a project. */
export const maxApproved = 500
/**
 * A version that the user has approved, one for each work. `project.json` has its path and what is in it,
 * so it is the same one on another computer. The stamp is for this computer only: while the file still
 * has it, nobody has to read it.
 */
export const ApprovedWork = z.object({
  file: path,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  stamp: stamp.optional(),
})

/** One version of a work. */
export type WorkVersion = { file: string; n: number; at: number; size: number; stamp: string }
/**
 * Files that are versions of one thing, such as `cover.png` and `cover-v2.png`. The key is the name that
 * they have in common, below the project.
 */
export type WorkItem = {
  key: string
  name: string
  /** The first one is the oldest. */
  versions: WorkVersion[]
  /** The version that the user has approved. `same` is false when its file has changed since. */
  approved?: { file: string; same: boolean }
}
/** The work of a project, the newest first. */
export type WorkList = { items: WorkItem[]; more: number }
/** Something that an agent made for a message. */
export type WorkMade = { file: string; stamp: string }

const id = z.string().min(1).max(100)
export const WorkAsk = z.discriminatedUnion('op', [
  z.object({ op: z.literal('workLook'), id, kind: z.enum(workKinds) }).strict(),
  /** Without `on`, nothing of this work is approved any more. Answers with the work. */
  z
    .object({
      op: z.literal('workApprove'),
      id,
      kind: z.enum(workKinds),
      item: path,
      file: path,
      stamp,
      on: z.boolean(),
    })
    .strict(),
  /** Puts the file as it was for a message beside it, as a new version. Answers with its path. */
  z.object({ op: z.literal('workBack'), id, key: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/) }).strict(),
])
export type WorkAsk = z.infer<typeof WorkAsk>
