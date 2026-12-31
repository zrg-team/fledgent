import { type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Filters and search on the left, result count and actions on the right.
 * With less room the filters become a select and the search can take its own line.
 */
export function ToolRow({
  children,
  found,
  tools,
}: {
  children: ReactNode
  found?: string
  tools?: ReactNode
}) {
  return (
    <div className="toolRow">
      {children}
      {(found || tools) && (
        <div className="push">
          {found && (
            <small className="shopCount" role="status">
              {found}
            </small>
          )}
          {tools}
        </div>
      )}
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
