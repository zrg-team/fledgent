import { marksIn } from '@fledgent/contracts'
import type { ReactNode } from 'react'

/** A text in which the words of a search stand out. */
export function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of marksIn(text, words).sort((a, b) => a[0] - b[0])) {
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
