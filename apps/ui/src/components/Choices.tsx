import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type ChoiceItem<Id extends string | number | boolean> = {
  id: Id
  /** Without it only the icon shows, and `tip` says what it means. */
  name?: ReactNode
  tip?: string
  icon?: LucideIcon
  count?: ReactNode
  /** The number is about something that needs the user. */
  asks?: boolean
  disabled?: boolean
}

/** One choice out of a few, side by side. The light plate below the chosen one glides to the next. */
export function Choices<Id extends string | number | boolean>({
  label,
  items,
  chosen,
  choose,
  name = '',
  children,
}: {
  label: string
  items: ChoiceItem<Id>[]
  /** Nothing is chosen while something else is shown instead. */
  chosen?: Id
  choose: (id: Id) => void
  /** A class, like `wide` for one that takes all the room there is. */
  name?: string
  /** One more at its end, that opens a list. */
  children?: ReactNode
}) {
  return (
    <div className={'seg ' + name} role="group" aria-label={label}>
      {items.map(({ id, name, tip, icon: Icon, count, asks, disabled }) => (
        <button
          key={String(id)}
          type="button"
          aria-pressed={chosen === id}
          aria-label={typeof name === 'string' ? undefined : tip}
          data-tip={tip}
          disabled={disabled}
          onClick={() => choose(id)}
        >
          {Icon && <Icon />}
          {name}
          {count !== undefined && <em data-ask={asks || undefined}>{count}</em>}
        </button>
      ))}
      {children}
    </div>
  )
}
