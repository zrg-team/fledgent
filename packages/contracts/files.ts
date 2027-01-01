import { z } from 'zod'
import type { Result } from './preview'

/** Sorted immediate children only. Folders come first, even across page boundaries. */
export type FolderPage = {
  stamp: string
  total: number
  folders: number
  from: number
  names: string[]
  index?: number
}
export type FileVersion = { stamp: string; revision: string; size: number }
export type ProjectFile = Result & {
  stamp: string
  /** Absent for binary files. Large sources are read a window at a time. */
  source?: { text: string; revision: string } | { paged: true }
}
export type FileLines = {
  rows: number
  done: boolean
  /** Zero marks the continuation of a very long line. */
  lines: [number, string][]
  row?: number
}
const id = z.string().min(1).max(100)
const path = z.string().max(32_767)
const stamp = z.string().max(100)
const offset = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const taskModes = ['off', 'project', 'ignored', 'private', 'custom'] as const
export type TaskLocation = { mode: (typeof taskModes)[number]; folder?: string }
export type WorkFile = { name: string; revision: string; text: string }
export type WorkFolder = {
  location: TaskLocation & { previous?: 'ignored' | 'private' | 'custom'; suggested?: 'ignored' }
  path: string
  handoffs: string
  files?: WorkFile[]
  stamp?: string
}
export const FilesAsk = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('filesTaskSettings'),
      id,
      mode: z.enum(taskModes),
      folder: path.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('filesWorkspace'),
      id,
      area: z.enum(['settings', 'tasks', 'handoffs']),
      since: stamp.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('filesWriteNote'),
      id,
      area: z.enum(['tasks', 'handoffs']),
      path,
      name: z.string().min(1).max(160),
      revision: stamp,
      text: z
        .string()
        .min(1)
        .max(512 * 1024),
    })
    .strict(),
  z
    .object({
      op: z.literal('filesList'),
      id,
      path,
      from: offset,
      around: z.string().max(1024).optional(),
      fresh: z.boolean().optional(),
    })
    .strict(),
  z.object({ op: z.literal('filesOpen'), id, path }).strict(),
  z
    .object({
      op: z.literal('filesChanges'),
      id,
      items: z.array(z.object({ path, stamp }).strict()).max(128),
    })
    .strict(),
  // Without a row, advance the sparse index by one bounded step.
  z
    .object({
      op: z.literal('filesLines'),
      id,
      path,
      stamp,
      from: offset.optional(),
      line: offset.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('filesSave'),
      id,
      path,
      revision: z.string().min(64).max(64),
      text: z.string().max(2 << 20),
    })
    .strict(),
])
export type FilesAsk = z.infer<typeof FilesAsk>
