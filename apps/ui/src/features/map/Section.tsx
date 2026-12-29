import { ChevronDown, type LucideIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** One kind of thing the agent has. Closed it is one line, with the state in words. */
export function Section({
  node,
  icon: Icon,
  title,
  count,
  auto,
  state,
  asks,
  open,
  toggle,
  port,
  children,
}: {
  /** Its name as a node of its own. Without one it is a part of the card around it. */
  node?: string
  icon: LucideIcon
  title: string
  count: ReactNode
  /** The agent learns from here by itself. */
  auto?: boolean
  state: string
  /** The state is something the user has to look at. */
  asks?: boolean
  open: boolean
  toggle: () => void
  port: ComponentProps<'div'>
  children: ReactNode
}) {
  const { t } = useI18n()
  const section = (
    <div className="nodePart" data-open={open} {...(!node && port)}>
      <button className="nodeRow" aria-expanded={open} onClick={toggle}>
        <Icon />
        <span>
          <span className="nodeName">
            <b className="cut">{title}</b>
            {auto && (
              <i className="autoTag" title={t('grow.check')}>
                {t('grow.tag')}
              </i>
            )}
          </span>
          {!open && (
            <small className="cut" data-asks={asks || undefined}>
              {state}
            </small>
          )}
        </span>
        <em>{count}</em>
        <ChevronDown />
      </button>
      {open && <div className="nodeBody">{children}</div>}
    </div>
  )
  if (!node) return section
  return (
    <div className="node" data-move={node} {...port}>
      {section}
    </div>
  )
}
