import type { Locale } from './locale'
import { cues as en } from './locales/en/cues'
import { cues as vi } from './locales/vi/cues'

/**
 * Words by which a sentence shows what it is about, as parts of a regular expression. Nobody reads
 * them, and they do not depend on the language of the page: people write in the one they like.
 */
export type Cues = {
  /** Somebody says something about themselves. */
  self: string
  /** An order starts with one of these, */
  order: string
  /** or has one of these somewhere. */
  rule: string
  /** Something can be found somewhere: how that is said, and what kind of place it is. */
  found: string
  where: string
  /** Somebody points to something, like in "see docs/api.md". */
  see: string
}
export const cues: Record<Locale, Cues> = { en, vi }
