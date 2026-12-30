import { fold, hasWords, marksIn, wordsOf, type FoundName } from '@fledgent/contracts'

/** Whether a word starts here. */
const starts = (text: string, at: number) => at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)
/** Where a word of the text begins with this, or -1. */
function begins(text: string, word: string) {
  let at = text.indexOf(word)
  while (at > 0 && !starts(text, at)) at = text.indexOf(word, at + 1)
  return at
}

/**
 * How well a name fits these words. Its start counts the most, then `also`, the words that the user does
 * not see and that are found only from their start, the first one before the others. What stands beside
 * it counts the least. 0 when a word is in none of them.
 */
function rate(name: string, note: string, also: string, words: string[]) {
  let sum = 0
  for (const word of words) {
    const at = name.indexOf(word),
      other = begins(also, word)
    if (at === 0) sum += 1
    else if (at > 0) sum += starts(name, at) ? 0.8 : 0.5
    else if (other >= 0) sum += other ? 0.7 : 0.75
    else if (note.includes(word)) sum += 0.3
    else return 0
  }
  return sum / words.length
}

/**
 * Finds names without the program for it, which also knows short forms and typos: for the sample, and
 * when that program does not answer.
 */
export function namesWith(
  text: string,
  names: { text: string; note?: string; also?: string }[],
  count: number,
): FoundName[] {
  const words = wordsOf(text)
  return names
    .map(({ text, note = '', also = '' }, at) => ({
      at,
      score: rate(fold(text), fold(note), fold(also), words),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, count)
    .map(({ at, score }) => {
      const { text, note = '' } = names[at]!
      // Whoever sees all words in the name does not need them a second time.
      const beside = hasWords(text, words) ? [] : marksIn(note, words)
      return { at, score, marks: marksIn(text, words), note: beside }
    })
}
