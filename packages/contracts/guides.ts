import { z } from 'zod'
import type { Client } from './clients'
import type { Mismatch } from './sync'

/** Every session starts with this text, so it stays short. */
export const maxInstructions = 6000
/** What the user tells one agent. It is added to what Fledgent gives every session of it. */
export const Instructions = z
  .string()
  .trim()
  .max(maxInstructions)
  .regex(/^[^\x00-\x08\x0b-\x1f\x7f]*$/)

/** How much of a file the page shows. */
export const maxGuideText = 6000
/** A text that a client reads by itself at the start of a session, before the first request. */
export type GuideFile = {
  path: string
  /** From the project, or from the home folder with `~`. */
  label: string
  /**
   * `usual` has a name that clients look for, such as AGENTS.md. `rules` is a folder with rules of a
   * client, and `memory` what it wrote down itself. A setting of a client names a `named` file, and
   * another file here an `import`.
   */
  kind: 'usual' | 'rules' | 'memory' | 'named' | 'import'
  /** Where it applies: this project, the folders around it, all projects, or set by an admin. */
  scope: 'project' | 'around' | 'user' | 'machine'
  /** Who reads it when a session starts in the project. */
  clients: Client[]
  size: number
  /** Files in a folder with rules. */
  files?: number
  /** The file that imports it. */
  by?: string
  /** The start of it. Empty for an address, which only the client opens. */
  text: string
}
export type InstructionBook = {
  gaps: Mismatch[]
  scheduled?: { id: string; side: string }[]
  common: string[]
  history: string[]
  additions: Partial<Record<Client, string>>
}
export type Guides = {
  book?: InstructionBook
  files: GuideFile[]
  /** Clients that find no text of their own in the project. */
  without: Client[]
}
export type GuideAsk = { op: 'guides'; id: string; project?: boolean }
