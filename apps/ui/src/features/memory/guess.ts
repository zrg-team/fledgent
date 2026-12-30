import type { MemoryKind } from '@fledgent/contracts'
import { cues, type Cues } from '@fledgent/i18n'

/** Whether a text matches in any of the languages. */
function matches(make: (words: Cues) => string) {
  const all = Object.values(cues).map((words) => new RegExp(make(words), 'iu'))
  return (text: string) => all.some((r) => r.test(text))
}
/**
 * A word that is not a part of another one. `\b` does not know the letters of Vietnamese, and the
 * accents have to stay: without them, "tối ưu" (optimize) would start like "tôi" (I).
 */
const word = (words: string) => String.raw`(?<![\p{L}\p{N}])(?:${words})(?![\p{L}\p{N}])`
/** A path, or the name of a file. */
const file = String.raw`[\\/]|\.\w{2,4}(?!\w)`

const self = matches((c) => word(c.self)),
  order = matches((c) => String.raw`^\W*` + word(c.order)),
  rule = matches((c) => word(c.rule)),
  see = matches((c) => String.raw`^\W*(?:${c.see})\s+\S*(?:${file})`),
  found = matches((c) => String.raw`(?<!\p{L})(?:${c.found})[^.]*(?:${file}|(?:${c.where})(?!\p{L}))`)
const address = /https?:\/\/|www\./i

/** What a sentence is probably about. The user sees the guess while typing, and can choose another. */
export function guessKind(text: string): MemoryKind {
  // The first look with these patterns takes several milliseconds, and most fields stay empty.
  if (!text) return 'project'
  if (self(text)) return 'user'
  const linked = address.test(text)
  if (see(text) || (linked && !order(text))) return 'reference'
  if (order(text) || rule(text)) return 'feedback'
  return linked || found(text) ? 'reference' : 'project'
}
