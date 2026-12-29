import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * One line of a list that opens its details beside the page. The whole line is the button. What else can
 * be done with it stands at its end.
 */
export function OpenRow({
  before,
  icon: Icon,
  tone,
  turns,
  name,
  about,
  chosen,
  open,
  children,
}: {
  /** Stands before the icon, like a check box. */
  before?: ReactNode
  icon: LucideIcon
  tone?: 'good' | 'warn'
  /** The icon turns while something is going on. */
  turns?: boolean
  name: ReactNode
  about?: ReactNode
  /** Its details are open. */
  chosen: boolean
  open: () => void
  children?: ReactNode
}) {
  return (
    <li className="row openRow" data-on={chosen || undefined}>
      {before}
      <span className="tile" data-tone={tone}>
        <Icon className={turns ? 'turning' : undefined} />
      </span>
      <button className="rowOpen" aria-expanded={chosen} onClick={open}>
        <b>{name}</b>
        {about && <small>{about}</small>}
      </button>
      {children}
    </li>
  )
}
