import { type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Above a list and always one line, so that the list stays where it is when details open beside it:
 * at the left what narrows it, at the right what can be done with it. With less room the filters become
 * a select (see FitRow.tsx) and the buttons keep only their icons.
 */
export function ToolRow({ children, tools }: { children: ReactNode; tools?: ReactNode }) {
  return (
    <div className="toolRow">
      {children}
      {tools && <div className="push">{tools}</div>}
    </div>
  )
}

/** A button of such a row. Its name shows when the pointer rests on it, as soon as only its icon is left. */
export function ToolButton({
  icon: Icon,
  name,
  more,
  count,
  main = false,
  soft = false,
  quiet = false,
  on,
  busy = false,
  disabled = busy,
  onClick,
}: {
  icon: LucideIcon
  name: string
  /** What else there is to know about it. */
  more?: string
  count?: number
  /** The one that most people come for. */
  main?: boolean
  /** Stands out a little: there is something to gain, but nothing waits for the user. */
  soft?: boolean
  /** Only its icon, with any room. */
  quiet?: boolean
  /** For one that turns something on and off. */
  on?: boolean
  /** It is at work. */
  busy?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={quiet ? 'iconBtn line' : main ? 'btn primary' : soft ? 'btn soft' : 'btn'}
      aria-label={count ? name + ' ' + count : name}
      aria-pressed={on}
      data-tip={more ? name + ' · ' + more : name}
      data-when={more ? undefined : 'icon'}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className={busy ? 'turning' : ''} />
      {!quiet && <span>{name}</span>}
      {!!count && <em className={main ? 'count' : undefined}>{count}</em>}
    </button>
  )
}
