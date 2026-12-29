import { marksIn, type Marks } from '@fledgent/contracts'
import type { ReactNode } from 'react'

/** A text in which the words of a search stand out. `marks` says where they are, if that is known. */
export function Marked({ text, words = [], marks }: { text: string; words?: string[]; marks?: Marks }) {
  const places = marks ?? (words.length ? marksIn(text, words) : [])
  if (!places.length) return text
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of places.toSorted((a, b) => a[0] - b[0])) {
    if (from < at) continue
    parts.push(text.slice(at, from), <mark key={from}>{text.slice(from, to)}</mark>)
    at = to
  }
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  )
}
