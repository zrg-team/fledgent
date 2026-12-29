import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** How something is doing: well, not so well, or there is nothing to say about it. */
export type MarkTone = 'good' | 'warn'

/** The mark at the start of a line, a card or the details: a letter, or an icon. */
export function ShelfMark({
  tone,
  icon: Icon,
  label,
  children,
}: {
  tone?: MarkTone
  icon?: LucideIcon
  /** What the letter means. An icon only repeats what the words beside it say. */
  label?: string
  children?: ReactNode
}) {
  return (
    <span
      className="shelfMark"
      data-tone={tone}
      role={label ? 'img' : undefined}
      aria-label={label}
      title={label}
      aria-hidden={!label || undefined}
    >
      {Icon ? <Icon /> : children}
    </span>
  )
}
