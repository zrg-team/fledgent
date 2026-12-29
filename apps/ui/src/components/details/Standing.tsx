import type { ReactNode } from 'react'
import { Chip } from '../Chip'

/** How something is doing in one word, and why. */
export function Standing({
  tone,
  word,
  children: why,
}: {
  tone?: 'good' | 'warn'
  word: string
  children: ReactNode
}) {
  return (
    <div className="standing">
      <Chip tone={tone}>{word}</Chip>
      <p>{why}</p>
    </div>
  )
}
