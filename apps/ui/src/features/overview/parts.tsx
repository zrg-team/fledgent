import {
  ArrowUpRight,
  Check,
  ChevronDown,
  LoaderCircle,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import type { Folds } from './folds'

/** What a click on its button does. It happens right here, and nobody leaves the map for it. */
export type Does = {
  icon: LucideIcon
  name: string
  /** More about it than its name. */
  tip?: string
  /** `asks` waits for the user, `main` is what most people want here. */
  as?: 'asks' | 'main' | 'danger'
  /** Only the icon shows. */
  plain?: boolean
  busy?: boolean
  disabled?: boolean
  /** With a promise the button turns until it is done, and then says so. */
  act: () => unknown
}
/** So long a button says that it has worked. */
const thanks = 1600

/** A button on a node, for what somebody most likely wants to do with it. */
export function Quick({ icon, name, tip = name, as, plain, busy, disabled, act }: Does) {
  const [state, set] = useState<'' | 'runs' | 'done'>('')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function run() {
    const answer = act()
    if (!(answer instanceof Promise)) return
    clearTimeout(timer.current)
    set('runs')
    const worked = await answer.then(
      (x) => x !== false,
      () => false,
    )
    set(worked ? 'done' : '')
    timer.current = window.setTimeout(() => set(''), thanks)
  }
  const turns = busy || state === 'runs',
    Icon = turns ? LoaderCircle : state === 'done' ? Check : icon
  return (
    <button
      type="button"
      className="btn small whQuick"
      data-as={as}
      data-plain={plain || undefined}
      data-done={state === 'done' || undefined}
      data-tip={plain || tip !== name ? tip : undefined}
      aria-label={name}
      disabled={disabled || turns}
      onClick={() => void run()}
    >
      <Icon className={turns ? 'turning' : undefined} />
      {!plain && <span className="whName">{name}</span>}
    </button>
  )
}

/** Something is not as it should be. A click leads to where it is solved. */
export function Warn({ text, tip, act }: { text: string; tip: string; act: () => void }) {
  return (
    <button type="button" className="whWarn" aria-label={text} data-tip={tip} onClick={act}>
      <TriangleAlert />
      <span className="cut whName">{text}</span>
    </button>
  )
}

/** Takes something away. The first click only asks, in the same place. */
export function Remove({ name, act }: { name: string; act: () => unknown }) {
  const { t } = useI18n()
  const [asked, ask] = useState(false)
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => ask(false), 4000)
    return () => clearTimeout(timer)
  }, [asked])
  return asked ? (
    <Quick icon={Trash2} name={t('overview.sure')} as="danger" act={act} />
  ) : (
    <Quick icon={Trash2} name={name} act={() => ask(true)} />
  )
}

/** One line of a card: what it is, how many, and a few words or a picture below. */
export function Line({
  icon,
  name,
  tag,
  count,
  quick,
  asks,
  children,
}: {
  icon: ReactNode
  name: string
  tag?: ReactNode
  count?: ReactNode
  quick?: ReactNode
  /** What waits for the user. It stands alone then. */
  asks?: string | false
  children?: ReactNode
}) {
  return (
    <>
      {icon}
      <span className="whLine">
        <span className="whTop">
          <b className="cut">{name}</b>
          {tag}
          {count !== undefined && <em>{count}</em>}
          {quick}
        </span>
        {asks ? <small data-asks>{asks}</small> : children}
      </span>
    </>
  )
}

/** Clicks that belong to something in a row, and not to the row itself. */
const own = 'button, label, input, select, textarea, a'

/**
 * The first row of a node. A click anywhere on it shows what is in it right there, and the next one
 * hides it again. The buttons on it do what they say.
 */
export function Row({
  id,
  folds,
  label,
  name = '',
  children,
}: {
  id: string
  folds: Folds
  /** What it is called, for somebody who does not see it. */
  label: string
  name?: string
  children: ReactNode
}) {
  return (
    <div
      className={'nodeRow whRow ' + name}
      // The wires stay at this row when the node gets longer.
      data-anchor
      onClick={(e: MouseEvent) => {
        if (!(e.target as Element).closest(own)) folds.toggle(id)
      }}
    >
      {children}
      <Turn id={id} folds={folds} label={label} />
    </div>
  )
}
function Turn({ id, folds, label }: { id: string; folds: Folds; label: string }) {
  return (
    <button
      type="button"
      className="whTurn"
      aria-label={label}
      aria-expanded={folds.isOpen(id)}
      onClick={() => folds.toggle(id)}
    >
      <ChevronDown />
    </button>
  )
}

/** One thing in an open node. A click shows the rest of it below, and what can be done with it. */
export function Item({
  id,
  folds,
  icon,
  name,
  note,
  end,
  asks,
  title,
  port,
  children,
}: {
  id: string
  folds: Folds
  icon: ReactNode
  name: ReactNode
  /** A second line. */
  note?: ReactNode
  end?: ReactNode
  asks?: boolean
  title?: string
  port?: ReturnType<Port>
  children: ReactNode
}) {
  const isOpen = folds.isOpen('in-' + id)
  return (
    <div className="whItem" data-open={isOpen || undefined} {...port}>
      <button
        type="button"
        className={'nodeLine' + (asks ? ' isAsking' : '')}
        data-anchor
        title={isOpen ? undefined : title}
        aria-expanded={isOpen}
        onClick={() => folds.toggle('in-' + id)}
      >
        {icon}
        <span>
          {/* Once it is open there is room for all of it. */}
          <span className={isOpen ? undefined : 'cut'}>{name}</span>
          {note && <small className="cut">{note}</small>}
        </span>
        {end !== undefined && <em>{end}</em>}
        <ChevronDown className="whSign" />
      </button>
      {isOpen && <div className="whMore">{children}</div>}
    </div>
  )
}

/** The first ones of a list, and those that somebody has opened from elsewhere. */
export function someOf<T>(list: T[], most: number, folds: Folds, id: string, name: (x: T) => string) {
  if (folds.isOpen('in-all-' + id)) return list
  return list.filter((x, i) => i < most || folds.isOpen('in-' + name(x)))
}
/** The last line of an open node. It shows the others right there, and has the way to the page, if any. */
export function Rest({
  id,
  folds,
  more = 0,
  page,
  go,
}: {
  id: string
  folds: Folds
  more?: number
  page?: string
  go?: () => void
}) {
  const { t } = useI18n()
  const all = folds.isOpen('in-all-' + id)
  return (
    <div className="whRest">
      {(more > 0 || all) && (
        <button type="button" onClick={() => folds.toggle('in-all-' + id)}>
          {all ? t('overview.fewer') : t('overview.others', { count: more })}
          <ChevronDown data-up={all || undefined} />
        </button>
      )}
      {page && (
        <button type="button" className="whPage" onClick={go}>
          {t('overview.openPage', { page })}
          <ArrowUpRight />
        </button>
      )}
    </div>
  )
}

/** A long list or text with a height of its own. The wheel moves it first, and then the map. */
export function Scroll({ name = '', children }: { name?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    // The map listens at a node around it, so React would hear about it too late.
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return
      const rest = e.deltaY > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop
      if (rest > 1) e.stopPropagation()
    }
    el.addEventListener('wheel', wheel, { passive: true })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  return (
    <div className={'whScroll ' + name} ref={ref}>
      {children}
    </div>
  )
}
