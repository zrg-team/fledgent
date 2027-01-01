import { clients as every, type Client, type Memory, type Mismatch } from '@fledgent/contracts'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Logo } from '../../components/Logo'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { useRows } from '../../lib/useRows'
import {
  answerOf,
  areas,
  canGuess,
  problems,
  type Answer,
  type Kind,
  type Plan,
  type Problem,
} from './model'
import { LoneRow, Row } from './Row'
import { RuleChoice } from './RuleChoice'
import { outcome, titleOf, useAbout, valueOf } from './words'

/** The height of a row, and of the name of a part that stays above them, see onboarding.css. */
const high = 54,
  lid = 36
/** A search is worth its place from here on. */
const many = 12

/**
 * The rows get their check marks one after the other, from the first one in sight. This comes before
 * they are fixed: once a mark is on its way, it no longer waits.
 */
export function lineUp() {
  const box = document.querySelector('.mmList')
  if (!box) return
  const { top, bottom } = box.getBoundingClientRect()
  let n = 0
  for (const row of box.querySelectorAll<HTMLElement>('.mmRow')) {
    const at = row.getBoundingClientRect()
    if (at.bottom > top && at.top < bottom) row.style.setProperty('--i', String(n++))
  }
}

export type Tab = 'all' | Kind
export type Only = 'any' | 'guess' | Problem
const none: Memory[] = []
type Group = { id: string; name: string; list: Mismatch[]; lone: Memory[] }

/**
 * What does not match, with a column for each client. It can be narrowed to one kind of thing, and to one
 * kind of problem. Memories have a list of their own. A large project has hundreds of rows, of which only
 * the visible ones are drawn.
 */
export function List({
  plan,
  lone: apart,
  clients,
  chosen,
  fixing,
  tab,
  go,
  first,
  open,
  pick,
  change,
}: {
  plan: Plan
  /** The memories that not all of them have. */
  lone?: Memory[]
  clients: readonly Client[]
  chosen?: string
  fixing: boolean
  tab: Tab
  go: (tab: Tab) => void
  /** What is shown at first. */
  first: Only
  open: (id: string) => void
  pick: (id: string, answer: Answer) => void
  change: (part: Partial<Plan>) => void
}) {
  const { t, fmt } = useI18n()
  const about = useAbout()
  const { list } = plan.from,
    lone = apart ?? none
  const [only, narrow] = useState<Only>(first),
    [query, look] = useState('')
  const wanted = query.trim().toLowerCase()
  const inTab = useMemo(
    () => (tab === 'all' ? list : tab === 'memory' ? [] : list.filter((x) => x.area === tab)),
    [tab, list],
  )
  const fits = (x: Mismatch, what: Only) =>
    what === 'any' || (what === 'guess' ? canGuess(x) : x.state === what)
  const chips = (['any', ...problems, 'guess'] as const)
    .map((id) => ({ id, of: inTab.filter((x) => fits(x, id)) }))
    .filter(({ id, of }) => id === 'any' || of.length)
  // Another kind may not have this problem at all.
  const now = chips.some((x) => x.id === only) ? only : 'any'

  const parts = useMemo((): Group[] => {
    const has = (...texts: string[]) => !wanted || texts.join(' ').toLowerCase().includes(wanted)
    if (tab === 'memory') {
      const hits = lone.filter((x) => has(x.title, ...x.clients.map((c) => names[c])))
      return hits.length ? [{ id: tab, name: t('setup.memoryPart'), list: [], lone: hits }] : []
    }
    const hits = inTab.filter(
      (x) =>
        fits(x, now) &&
        has(
          titleOf(x),
          ...x.sides.flatMap((s) => [
            ...[valueOf(t, x, s), s.text ?? ''],
            ...s.places.map((p) => p.file),
            ...s.clients.map((c) => names[c]),
          ]),
          outcome(t, x, answerOf(plan, x)),
        ),
    )
    // Below one kind it is the problem that tells them apart.
    const groups =
      tab === 'all'
        ? areas.map((id) => ({ id, name: t(`setup.part_${id}`), of: hits.filter((x) => x.area === id) }))
        : problems.map((id) => ({
            ...{ id, name: t(`setup.group_${id}`), of: hits.filter((x) => x.state === id) },
          }))
    const order = (x: Mismatch) => (canGuess(x) ? 0 : 1 + problems.indexOf(x.state as Problem))
    return groups
      .map(({ of, ...g }) => ({
        ...{ ...g, lone: [] },
        // What nothing shows is worth a look, so it comes first in each part.
        list: of
          .map((x, i) => ({ x, i }))
          .sort((a, b) => order(a.x) - order(b.x) || a.i - b.i)
          .map(({ x }) => x),
      }))
      .filter((g) => g.list.length)
    // The answers do not move a row, so nothing jumps while the user goes through them.
  }, [tab, now, inTab, lone, wanted, t])

  const tabs = [
    { id: 'all' as const, name: t('setup.tab_all'), count: list.length },
    ...areas.map((id) => {
      const of = list.filter((x) => x.area === id)
      return { id, name: t(`setup.part_${id}`), count: of.length }
    }),
    { id: 'memory' as const, name: t('setup.part_memory'), count: lone.length },
  ].filter((x) => x.count)
  return (
    <section
      className="obBox mmBox"
      data-fixing={fixing || undefined}
      style={{ '--clients': Math.max(1, clients.length) } as CSSProperties}
    >
      <div className="toolRow">
        <Filters label={t('setup.kind')} items={tabs} chosen={tab} choose={go} />
        {list.length + lone.length > many && (
          <SearchBox
            label={t('setup.search')}
            placeholder={t('setup.search')}
            value={query}
            change={look}
            clear={() => look('')}
          />
        )}
      </div>
      {chips.length > 2 && (
        <div className="mmOnly" role="group" aria-label={t('setup.problem')}>
          {chips.map(({ id, of }) => (
            <button key={id} aria-pressed={now === id} onClick={() => narrow(id)}>
              {t(`setup.only_${id}`)} <small>{fmt.number(of.length)}</small>
            </button>
          ))}
          {inTab.some(canGuess) && <RuleChoice short plan={plan} change={change} />}
        </div>
      )}
      {tab === 'memory' && <p className="mmAbout">{t('setup.memoryAbout')}</p>}
      <div className="mmList" key={tab + now} tabIndex={0} role="region" aria-label={t('setup.step_look')}>
        <div className="mmHeads" aria-hidden="true">
          <span />
          <span />
          {clients.map((c) => (
            <span key={c}>
              <Logo index={every.indexOf(c)} />
              <b className="cut">{names[c]}</b>
            </span>
          ))}
          <span>{t('setup.nowCounts')}</span>
        </div>
        {parts.map((p) => {
          const more = { chosen, name: p.name, count: fmt.number(p.list.length + p.lone.length) }
          return p.lone.length ? (
            <Part key={p.id} {...more} list={p.lone}>
              {(x) => <LoneRow key={x.id} x={x} clients={clients} chosen={chosen === x.id} open={open} />}
            </Part>
          ) : (
            <Part key={p.id} {...more} list={p.list}>
              {(x) => (
                <Row
                  key={x.id}
                  {...{ x, clients, open, pick }}
                  answer={answerOf(plan, x)}
                  why={about.why(plan, x)}
                  chosen={chosen === x.id}
                />
              )}
            </Part>
          )
        })}
        {!parts.length && <p className="mmNone">{t('setup.noHit', { query: query.trim() })}</p>}
      </div>
    </section>
  )
}

/** Rows below their name, which stays in sight. */
function Part<X extends { id: string }>({
  list,
  name,
  count,
  chosen,
  children,
}: {
  list: X[]
  name: string
  count: string
  /** The row with its details open. */
  chosen?: string
  children: (x: X) => ReactNode
}) {
  const keys = useMemo(() => list.map((x) => x.id), [list])
  const rows = useRows(keys, () => high, {
    changed(rows) {
      rows.lid = lid + (rows.box?.querySelector<HTMLElement>('.mmHeads')?.offsetHeight ?? 0)
    },
  })
  rows.among = true
  // Its details take a part of the room, and then every row is higher. It stays in sight, also when
  // they are closed again.
  const last = useRef(chosen)
  useEffect(() => {
    const key = chosen ?? last.current
    last.current = chosen
    if (!key || !keys.includes(key)) return
    const timer = setTimeout(() => rows.show(key, 'near'), 60)
    return () => clearTimeout(timer)
  }, [chosen])
  const attach = useCallback((el: HTMLDivElement | null) => {
    rows.setList(el)
    rows.setBox(el?.closest<HTMLElement>('.mmList') ?? null)
  }, [])
  return (
    <section aria-label={name}>
      <div className="mmPart">
        <h2>
          {name} <small>{count}</small>
        </h2>
      </div>
      <div ref={attach}>
        <div />
        {list.slice(rows.from, rows.to).map(children)}
        <div />
      </div>
    </section>
  )
}
