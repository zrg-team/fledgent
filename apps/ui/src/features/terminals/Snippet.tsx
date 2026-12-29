import type { Hit } from '@fledgent/contracts'
import type { ReactNode } from 'react'

/** The text around the words of a search. */
export function Snippet({ hit: { text, marks } }: { hit: Hit }) {
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of marks) {
    parts.push(text.slice(at, from), <mark key={from}>{text.slice(from, to)}</mark>)
    at = to
  }
  return (
    <span className="tmSnippet">
      {parts}
      {text.slice(at)}
    </span>
  )
}
