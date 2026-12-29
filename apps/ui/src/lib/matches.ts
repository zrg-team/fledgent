import { hasWords, wordsOf } from '@fledgent/contracts'

/** Every word of the search has to appear somewhere in the texts. */
export const matches = (query: string, ...texts: (string | undefined)[]) =>
  hasWords(texts.join(' '), wordsOf(query))
