import { z } from 'zod'
import type { Result } from './preview'

export type FileStatus =
  | 'modified'
  | 'staged'
  | 'added'
  | 'untracked'
  | 'deleted'
  | 'renamed'
  | 'conflict'
  | 'ignored'
export type FileMarks = [string, FileStatus][]
const fileAction = z.enum(['newFile', 'newFolder', 'move', 'copy', 'trash', 'reveal'])
export type FileAction = z.infer<typeof fileAction>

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
/** An image that was pasted into a task. Only files with such a name are ever deleted. */
const taskImage = z.string().regex(/^t-\d{1,12}-[0-9a-f]{8}\.(?:png|jpg|gif|webp)$/)
const offset = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const taskModes = ['off', 'project', 'ignored', 'private', 'custom'] as const
/** `agreed`: systems whose rule may count for more than this project. Only a change sends it. */
export type TaskLocation = { mode: (typeof taskModes)[number]; folder?: string; agreed?: string[] }
export type WorkFile = { name: string; revision: string; text: string }
export type WorkFolder = {
  location: TaskLocation & { previous?: 'ignored' | 'private' | 'custom'; suggested?: 'ignored' }
  path: string
  handoffs: string
  files?: WorkFile[]
  stamp?: string
}
/** An image of a task is a file in `images` beside the tasks. Clients can look at these types. */
export const maxImageBytes = 10e6
export const imageTypes = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
export const FilesAsk = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('filesTaskSettings'),
      id,
      mode: z.enum(taskModes),
      folder: path.optional(),
      agreed: z.array(z.string().max(40)).max(20).optional(),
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
  /** Keeps a new image. It never replaces one. */
  z
    .object({
      op: z.literal('filesAddImage'),
      id,
      path,
      name: taskImage,
      /** In Base64, which takes four characters for three bytes. */
      data: z
        .string()
        .min(1)
        .max(Math.ceil(maxImageBytes / 3) * 4),
    })
    .strict(),
  /**
   * Deletes an image that was taken out of a task, and answers with it as a data URL, so that undo can
   * keep it again. Nothing happens while any task still shows it.
   */
  z.object({ op: z.literal('filesRemoveImage'), id, path, name: taskImage }).strict(),
  /** Moves a task to the trash, with the images that only it shows. */
  z
    .object({
      op: z.literal('filesRemoveTask'),
      id,
      path,
      name: z.string().regex(/^t-\d{1,12}\.md$/),
      revision: stamp,
    })
    .strict(),
  /** An image as a data URL. `src` is what the Markdown of a task says, without any escapes. */
  z.object({ op: z.literal('filesImage'), id, src: path.min(1) }).strict(),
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
  z.object({ op: z.literal('filesStatus'), id }).strict(),
  z
    .object({ op: z.literal('filesManage'), id, action: fileAction, path, target: path.optional() })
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
