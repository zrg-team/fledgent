import type { TeamMember } from '@fledgent/contracts'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import type { Edit } from './Team'

export type SectionProps = {
  ctx: Ctx
  m: TeamMember
  update: (edit: Edit) => Promise<boolean>
}

/** What somebody has opened is open for the next member too, so that two of them can be compared. */
const opened = new Set<string>()

/** One part of a member: in a sentence what it has, and once it is open, everything that can be changed. */
export function Part({
  id,
  name,
  icon: Icon,
  about,
  aside,
  children,
}: {
  id: string
  name: string
  icon: LucideIcon
  about: ReactNode
  /** What can be done without opening it. */
  aside?: ReactNode
  children: ReactNode
}) {
  const box = useRef<HTMLElement>(null)
  const [open, show] = useState(opened.has(id))
  function flip() {
    show(!open)
    if (open) opened.delete(id)
    else {
      opened.add(id)
      // The last ones open below the end of a small window.
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }))
    }
  }
  return (
    <section className="memberPart" ref={box}>
      <h3>
        <button type="button" className="memberLine" aria-expanded={open} onClick={flip}>
          <Icon />
          <span className="col">
            <b>{name}</b>
            {!open && <small>{about}</small>}
          </span>
          <ChevronRight />
        </button>
        {aside}
      </h3>
      {open && <div className="memberPartBody">{children}</div>}
    </section>
  )
}

/** Finds something in a long list. Escape empties it first, and closes the panel only after that. */
export function Find({ value, set }: { value: string; set: (text: string) => void }) {
  const { t } = useI18n()
  return (
    <input
      type="search"
      aria-label={t('team.search')}
      placeholder={t('team.search')}
      value={value}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !value) return
        e.stopPropagation()
        set('')
      }}
    />
  )
}

/** The first entries of a long list, and a button for the next ones. */
export function Some({ children, first = 12 }: { children: ReactNode[]; first?: number }) {
  const { t } = useI18n()
  const [count, show] = useState(first)
  const left = children.length - count
  return (
    <>
      {children.slice(0, count)}
      {left > 0 && (
        <button type="button" className="link kitWord" onClick={() => show(count + 24)}>
          {t('team.moreItems', { count: left })}
        </button>
      )}
    </>
  )
}

/** Whether a member also uses what the whole project has, and which of it. */
export function FromProject({
  of,
  on,
  change,
  used,
  children,
}: {
  /** The name of the part, because each of them has this switch. */
  of: string
  on: boolean
  change: (on: boolean) => void
  /** How much of it is in use. */
  used: string
  /** All of it. Without anything in the project there is nothing to open. */
  children?: ReactNode
}) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  const opens = on && !!children
  const words = (
    <span className="col">
      <span>{t('team.fromProject')}</span>
      <small>{on ? used : t('team.ownOnly')}</small>
    </span>
  )
  return (
    <>
      <div className="kitRow">
        {opens ? (
          <button type="button" className="toolsOf" aria-expanded={open} onClick={() => show(!open)}>
            <ChevronRight />
            {words}
          </button>
        ) : (
          <span className="toolsOf">{words}</span>
        )}
        <Toggle on={on} flip={() => change(!on)} label={of + ' · ' + t('team.fromProject')} />
      </div>
      {opens && open && <div className="kitShared">{children}</div>}
    </>
  )
}
