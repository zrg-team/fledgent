import { z } from 'zod'
import { Client } from './clients'
import { Resume } from './terminal'

/** What an agent can have made. `pictures` is a folder with many of them. */
export type ResultKind =
  | 'page'
  | 'pictures'
  | 'picture'
  | 'video'
  | 'sound'
  | 'pdf'
  | 'model'
  | 'text'
  /** Only listed for a session. A project has too much of it. */
  | 'code'
  | 'file'
export type Result = {
  /** Project-relative, or absolute for a generated picture. Always uses `/`. */
  path: string
  /** The session that owns this picture in the client's image folder. */
  generated?: ResultSession
  kind: ResultKind
  size: number
  at: number
  title?: string
  count?: number
  /** This individual file may also be handed to its default application. */
  external?: boolean
}
/** A website of the project that needs its own program to be seen. */
export type Site = {
  /** Below the project. Empty for the project itself. */
  folder: string
  script: string
  manager: string
  installed: boolean
}
/** How that program is doing. `terminal` shows what it says. */
export type SiteRun = {
  state: 'installing' | 'starting' | 'ready' | 'failed'
  terminal: string
  /** Where Fledgent shows it. */
  url?: string
  /** Its own address, for other browsers. */
  own?: string
}
export type Results = { files: Result[]; more: number; site: Site | null; run?: SiteRun }

/** What is in a text or code file. `cut` means that it goes on. */
export type ResultText = { text: string; cut: boolean }

/** 3D files that Fledgent draws itself. The computer has a program for the others. */
export const modelEnds = ['glb', 'gltf', 'stl', '3mf', 'obj', 'vox']
/**
 * What the 3D view found in a file, or null when it shows nothing. Sizes are in the unit of its
 * format, if it has one.
 */
export type ModelFacts = {
  size: [number, number, number]
  unit?: 'm' | 'mm'
  triangles: number
  parts: number
  /** The names of its animations. */
  clips: string[]
}
export const modelSides = ['start', 'front', 'side', 'top'] as const
/** How the page wants to see it. `clip` is the animation that plays, or none. */
export type ModelLook = { from?: (typeof modelSides)[number]; lines?: boolean; clip?: number | null }

const id = z.string().min(1).max(100)
const path = z.string().max(32_767)
/** The language of the page, for a file that is shown with a text of Fledgent. */
const locale = z.string().max(12).optional()
/** A session of a client, by the ID that the client gave it. */
const ResultSession = z.object({ client: Client, key: Resume }).strict()
export type ResultSession = z.infer<typeof ResultSession>
const optionalSession = ResultSession.optional()
/** Questions about the results of an agent. They change nothing in the project. */
export const PreviewAsk = z.discriminatedUnion('op', [
  /** All of the project, or with `session` only what this one has made and changed. */
  z.object({ op: z.literal('previewList'), id, session: optionalSession }).strict(),
  /** Answers with the text of a file. */
  z.object({ op: z.literal('previewRead'), id, path }).strict(),
  /**
   * Answers with the address of a file, on a server that only this computer reaches. With `work` the page
   * also says where somebody points in a picture or a video.
   */
  z
    .object({
      op: z.literal('previewOpen'),
      id,
      path,
      locale,
      generated: optionalSession,
      work: z.boolean().optional(),
    })
    .strict(),
  /** Answers with the address of a small picture of a file, or null when there is nothing to draw. */
  z.object({ op: z.literal('previewStill'), id, path }).strict(),
  /** Starts the website of the project. With `install` its packages are installed first. */
  z.object({ op: z.literal('previewRun'), id, install: z.boolean().optional() }).strict(),
  z.object({ op: z.literal('previewStop'), id }).strict(),
  /**
   * Outside of the app: in the browser, in its folder or in the program for such files. Without a
   * path it is the project itself.
   */
  z
    .object({
      op: z.literal('previewShow'),
      id,
      path,
      where: z.enum(['browser', 'folder', 'program']),
      locale,
      generated: optionalSession,
    })
    .strict(),
])
export type PreviewAsk = z.infer<typeof PreviewAsk>
