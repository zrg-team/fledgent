import { fold, hasWords, marksIn, wordsOf, type FoundName } from '@fledgent/contracts'

/**
 * How well a name fits these words. Its start counts the most, and what stands beside it the least.
 * 0 when a word is in neither.
 */
function rate(name: string, note: string, words: string[]) {
  let sum = 0
  for (const word of words) {
    const at = name.indexOf(word)
    if (at === 0) sum += 1
    else if (at > 0) sum += /[\p{L}\p{N}]/u.test(name[at - 1]!) ? 0.5 : 0.8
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
  names: { text: string; note?: string }[],
  count: number,
): FoundName[] {
  const words = wordsOf(text)
  return names
    .map(({ text, note = '' }, at) => ({ at, score: rate(fold(text), fold(note), words) }))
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
