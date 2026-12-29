/** Letters the way they are compared: small, and without their accents. The Rust side does the same. */
export const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
export const wordsOf = (text: string) => fold(text).split(/\s+/).filter(Boolean)
/** Whether a text has all of these words, in any order. */
export function hasWords(text: string, words: string[]) {
  const all = fold(text)
  return words.every((word) => all.includes(word))
}

/** Where the words are in a text, as pairs of a start and an end. */
export function marksIn(text: string, words: string[]) {
  const all = fold(text)
  if (!words.some((word) => all.includes(word))) return []
  // An accent can be a letter of its own, and then the places are not the same.
  const from: number[] = []
  if (all.length !== text.length)
    for (let i = 0; i < text.length; i++) for (const _ of fold(text[i]!)) from.push(i)
  const place = (i: number) => (from.length ? (from[i] ?? text.length) : i)
  const found: [number, number][] = []
  for (const word of words)
    for (let at = all.indexOf(word); at >= 0; at = all.indexOf(word, at + word.length))
      found.push([place(at), place(at + word.length)])
  return found
}
