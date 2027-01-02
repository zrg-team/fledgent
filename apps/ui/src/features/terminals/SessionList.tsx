import type { Hit, SearchedSession, StoredSession } from '@fledgent/contracts'
import { wordsOf } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Columns2, LogIn, Plus } from 'lucide-react'
import {
  type KeyboardEvent,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { Ctx } from '../../app/context'
import { defaultIcon } from '../../components/Brand'
import { Choices } from '../../components/Choices'
import { Filtered, FilterMenu } from '../../components/FilterMenu'
import { Notice } from '../../components/Notice'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { useRows } from '../../lib/useRows'
import { save, saved } from '../../lib/saved'
import { useSame, useShared } from '../../lib/useSteady'
import { HandoffButton } from '../tasks/HandoffButton'
import { nameOfSource } from './source'
import { FindContext } from './find'
import { fold, useFolds } from './Fold'
import { GroupRow, MoreRow } from './GroupRow'
import {
  countsOf,
  type Done,
  finishedId,
  guessRow,
  liveRows,
  type ListRow,
  type ListTab,
  outsideMood,
  saidRows,
} from './list'
import { dayRows, daysOf, doneOf } from './days'
import { keyOf, moodOf } from './model'
import { OutsideRow, wanted } from './OutsideRow'
import { OverRow } from './OverRow'
import { boundsOf, factsAway, factsHere, factsStored, fitting, isNarrow, type Filter } from './filter'
import { useSessionFilters } from './SessionFilters'
import { SessionRow } from './SessionRow'
import { SaidRow } from './StoredRow'
import { useActs } from './useActs'
import { useChats } from './useChats'
import { useEarlier } from './useEarlier'

/** More is read when less than this many pixels are left. */
const soon = 1500

/** What the arrow keys go through. */
const stops =
  'input, .tmRows :is(.slFold, .slRow, .slMore, .slSame, .tmRow, .tmWork, .tmMore, .tmPlace):not(:disabled)'
/** Whether the finished ones of all projects are open. */
const place = 'fledgent-finished-sessions'
/** The head of the part that is being read stays over the rows, and is this high. */
const lid = 34
const noLimits: ReadonlyMap<string, number> = new Map()

/** Puts the keyboard on the session that is shown, wherever it is in the list. */
export type ListHandle = { focus: () => void }

/**
 * What goes on, and below it what is over, day by day. Sessions in other windows have a tab of their
 * own. With `agent` the list has only this project. Else what is over opens with a line at the end. The
 * field above finds sessions by their name and by what was said in them. Only the rows that can be
 * seen are on the page, so thousands of them are as quick as a few.
 */
export function SessionList({
  ctx,
  ref,
  agent: only,
  filter,
  narrow,
  all,
  done,
}: {
  ctx: Ctx
  ref: Ref<ListHandle>
  agent?: string
  /** Only the sessions that fit it are there. */
  filter: Filter
  narrow: (next: Filter) => void
  /** Shows them side by side. Absent when there is only one. */
  all?: () => void
  /** It is a popover, and something was chosen in it. */
  done?: () => void
}) {
  const { t, fmt } = useI18n()
  const { terminals } = ctx,
    { chosen, fresh, spot } = terminals
  const filtered = isNarrow(filter),
    fits = useMemo(() => fitting(filter), [filter])
  const list = useMemo(
    () => (filtered ? terminals.list.filter((x) => fits(factsHere(x))) : terminals.list),
    [terminals.list, filtered, fits],
  )
  const acts = useActs(ctx, done),
    { closed, openDays } = useFolds(),
    finding = useContext(FindContext)
  const [text, setText] = useState(''),
    /** The sessions that show everything they run and have run. */
    [opened, setOpened] = useState<ReadonlySet<string>>(
      () => new Set(saved(place) === 'open' ? [finishedId] : []),
    ),
    [limits, setLimits] = useState(noLimits),
    [top, setTop] = useState<string>(),
    [picked, setTab] = useState<ListTab>(spot?.kind === 'outside' ? 'outside' : 'here')
  const words = useMemo(() => wordsOf(text), [text])
  const names = useMemo(() => new Map(ctx.db.agents.map((a) => [a.id, a])), [ctx.db.agents])

  const icons = useShared(
    useMemo(
      () => Object.fromEntries(ctx.db.agents.map((a, n) => [a.id, a.icon ?? defaultIcon(n)])),
      [ctx.db.agents],
    ),
  )

  const box = useRef<HTMLElement>(null)
  useEffect(() => setLimits(noLimits), [only, filter])
  // The new list begins at its start.
  const change = useCallback(
    (next: Filter) => {
      narrow(next)
      box.current?.scrollTo(0, 0)
    },
    [narrow],
  )
  const groups = useSessionFilters({ agents: ctx.db.agents, icons, only, filter, change })
  // Those above are in their own part of the list. One that ends or moves changes this part.
  const taken = useSame(
    useMemo(
      () => [
        ...terminals.list.flatMap((x) => (x.resume ? [keyOf({ client: x.client, key: x.resume })] : [])),
        ...ctx.outside.list.map(keyOf),
      ],
      [terminals.list, ctx.outside.list],
    ),
  )
  const above = useMemo(() => new Set(taken), [taken])
  const { member, client, state } = filter
  const which = { agent: only ?? filter.project, member, client, ...boundsOf(filter.span) }
  const earlier = useEarlier(which, text, taken.join())
  const chats = useChats(text, which)
  const theirs = useMemo(() => {
    if (!filtered) return ctx.outside.list
    // Another window does not know whose session it has. What was read from the disk does.
    const own = member && new Set(earlier.found?.list.map(keyOf))
    return ctx.outside.list.filter((x) => fits(factsAway(x)) && (!own || own.has(keyOf(x))))
  }, [ctx.outside.list, filtered, fits, member, earlier.found])
  const outside = { ...ctx.outside, list: theirs }
  // The last one there can end or come over while the tab is open.
  const tab = outside.list.length ? picked : 'here'
  const current =
    spot?.kind === 'outside'
      ? spot.name
      : spot?.kind === 'stored'
        ? 'earlier:' + spot.session.id
        : chosen
  const searched = words.length > 0,
    /** What is over is not even read on where nobody wants it. */
    past = !state || state === 'finished',
    lists = past && (!!only || searched || filtered || opened.has(finishedId))
  const live = useMemo(
    () =>
      liveRows({
        ...{ list, names, closed, opened, fresh, words, tab, current, only, outside: outside.list },
        narrow: filtered,
      }),
    [list, names, closed, opened, fresh, words, tab, current, only, outside.list, filtered],
  )
  // A session that works changes every second. What is over does not, and there can be thousands of them.
  const ended = useShared(useMemo(() => list.filter((x) => x.ended), [list]))
  const old = useMemo(
    // Until the other windows were looked at, one that runs could belong to them.
    () =>
      earlier.found?.list.filter(
        (s) =>
          !above.has(keyOf(s)) &&
          (earlier.old ? outside.ready && terminals.ready : !s.runs || outside.ready) &&
          fits(factsStored(s)),
      ),
    [earlier.found, earlier.old, above, outside.ready, terminals.ready, fits],
  )
  const over = useMemo(() => doneOf(ended, old, words, names), [ended, old, words, names])
  const days = useMemo(() => daysOf(over, !searched), [over, searched])
  const read = earlier.found?.list.length ?? 0,
    whole = !!earlier.found && read >= earlier.found.total,
    follows = live.length > 0
  const pastRows = useMemo(
    () =>
      lists
        ? dayRows(days, { closed, openDays, limits, opened, current, searched, whole, follows })
        : [],
    [lists, days, closed, openDays, limits, opened, current, searched, whole, follows],
  )
  // Which of them run, and how, is only known here.
  const said = useMemo(() => {
    const all = chats.searched ? chats.chats?.list : undefined
    if (!state || !all) return all
    const runs = new Map(ctx.outside.list.map((x) => [keyOf(x), factsAway(x).state]))
    for (const x of terminals.list)
      if (x.resume) runs.set(keyOf({ client: x.client, key: x.resume }), factsHere(x).state)
    return all.filter((s) => (runs.get(keyOf(s)) ?? 'finished') === state)
  }, [chats.searched, chats.chats, state, ctx.outside.list, terminals.list])
  const rows = useMemo<ListRow[]>(
    () => [
      ...live,
      ...pastRows,
      ...(chats.searched ? saidRows(said ?? [], !live.length && !pastRows.length) : []),
    ],
    [live, pastRows, said, chats.searched],
  )
  /** So many are over. Unknown until they were counted. */
  const count = earlier.found && earlier.found.total - read + over.length
  const finished = !only && !searched && !filtered && count !== 0 && { open: lists, count }
  const away = useMemo(() => countsOf(outside.list.map(outsideMood)), [outside.list])
  const mine = useMemo(() => countsOf(list.filter((x) => !x.ended).map(moodOf)), [list])
  const lines = useSame(useMemo(() => rows.map((r) => r.key), [rows]))
  const view = useRows(lines, (i) => guessRow(rows[i]!), {
    changed(view) {
      const from = view.first()
      let at = Math.min(from, rows.length - 1)
      while (at > 0 && rows[at]!.kind !== 'group') at--
      setTop(view.box!.scrollTop > 2 && rows[at]?.kind === 'group' ? rows[at]!.key : undefined)
      if (view.left().end > soon) return
      if (chats.searched) chats.more()
      else if (lists) earlier.more()
    },
  })

  view.lid = lid
  box.current = view.box ?? null
  // What was asked for can be only in the other tab.
  useEffect(() => {
    if (state && !mine.all && away.all) setTab('outside')
  }, [filter])
  // A session that opens on the page can be in the other tab.
  const shows = useRef(current)
  useEffect(() => {
    if (shows.current === current) return
    shows.current = current
    // One that is over is below both.
    const over = spot?.kind === 'stored' || (!spot && terminals.list.find((x) => x.id === chosen)?.ended)
    if (current && !over) setTab(spot?.kind === 'outside' ? 'outside' : 'here')
  }, [current])
  // Whoever goes to a session in a closed project wants to see where it is.
  const before = useRef(chosen)
  useEffect(() => {
    if (before.current === chosen) return
    before.current = chosen
    const part = rows.find((r) => r.kind === 'group' && r.holds)
    if (part?.kind === 'group') fold(part.id, true)
  }, [chosen])
  // Whoever asks for the finished ones wants to see them at once.
  const leads = useRef(false)
  useEffect(() => {
    const day = leads.current && rows.find((r) => r.kind === 'group' && r.over)
    if (!day) return
    leads.current = false
    view.show(day.key, 'start')
  }, [rows])
  // It can be in the list only after the next answer, or when its project has opened.
  const wants = useRef(current)
  useEffect(() => {
    wants.current = current
  }, [current])
  useEffect(() => {
    if (!wants.current || !lines.includes(wants.current)) return
    view.show(wants.current, 'near')
    wants.current = undefined
  }, [current, lines])
  const nav = useRef<HTMLElement>(null),
    asked = useRef(false)
  // Whoever opens it as a popover can type at once.
  useEffect(() => {
    if (done) nav.current!.querySelector('input')?.focus()
  }, [])
  function key(e: KeyboardEvent<HTMLElement>) {
    const from = e.target as HTMLElement,
      step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return
    if (step) {
      const all = [...nav.current!.querySelectorAll<HTMLElement>(stops)],
        at = all.indexOf(from)
      if (at < 0) return
      e.preventDefault()
      all[at + step]?.focus()
    } else if (e.key === 'Enter' && from instanceof HTMLInputElement && words.length) {
      e.preventDefault()
      nav.current!.querySelector<HTMLElement>('.slRow, .tmRow')?.click()
    }
  }
  useImperativeHandle(ref, () => ({
    focus() {
      asked.current = true
      const holds = rows.find((r) => r.kind === 'group' && r.holds)?.key
      const key = holds ?? current
      if (key && lines.includes(key)) view.show(key, 'near')
    },
  }))
  useLayoutEffect(() => {
    if (!asked.current) return
    const row = nav.current!.querySelector<HTMLElement>('[aria-current], [data-holds="true"]')
    if (!row) return
    asked.current = false
    row.focus({ preventScroll: true })
  })

  const toggle = useCallback(
    (name: string) =>
      setOpened((old) => {
        const next = new Set(old)
        if (!next.delete(name)) next.add(name)
        if (name === finishedId) save(place, next.has(name) ? 'open' : 'closed')
        return next
      }),
    [],
  )
  // Both keep their names here, because the rows are only drawn again when their session changes.
  const now = { list: terminals.list, outside: ctx.outside, only, text, finding, acts }
  const how = useRef(now)
  how.current = now
  /** An earlier session. It can run in a terminal of another project. */
  const openStored = useCallback((s: StoredSession) => {
    const { acts, only } = how.current
    if (s.runs?.terminal) acts.openTerminal(s.runs.terminal)
    else acts.look({ kind: 'stored', agent: only, session: s })
  }, [])
  const showDone = useCallback((d: Done) => {
    if (d.x) how.current.acts.choose(d.x.id)
    else openStored(d.s!)
  }, [])
  /** Opens a conversation at the place that was found, wherever its session is. */
  const openSaid = useCallback(({ hits, count: _, ...s }: SearchedSession, hit?: Hit) => {
    const { list, outside, text, finding, acts } = how.current
    const here = list.find((x) => x.client === s.client && x.resume === s.key)
    if (here) acts.choose(here.id)
    else if (outside.list.some((x) => keyOf(x) === keyOf(s)))
      acts.look({ kind: 'outside', name: keyOf(s) })
    else openStored(s)
    if (hits.length) finding.set({ of: nameOfSource(s), text: text.trim(), hit })
  }, [])

  const projectOf = (id: string | null) =>
    only ? undefined : (names.get(id ?? '')?.name ?? t('terminals.otherProject'))
  const comes = outside.list.filter((x) => !x.copy && !x.waits && (!only || x.agent === only))
  const head = (r: Extract<ListRow, { kind: 'group' }>, floats?: boolean) => (
    <GroupRow key={r.key} row={r} floats={floats} busy={r.group === 'said' && chats.asking} />
  )
  function draw(r: ListRow) {
    if (r.kind === 'here') {
      const { x } = r,
        on = x.id === chosen && (!spot || spot.kind === 'task')
      return (
        <SessionRow
          {...{ x, on, toggle, acts }}
          // The questions of a run have no rows of their own here.
          current={on && (!spot || !!x.run)}
          project={projectOf(x.agent)}
          icon={only && !x.member ? undefined : icons[x.agent]}
          motionIndex={r.motionIndex}
          task={spot?.kind === 'task' && spot.terminal === x.id ? spot.id : undefined}
          fresh={fresh.has(x.id)}
          open={opened.has(x.id)}
        />
      )
    }
    if (r.kind === 'outside') {
      const { x, key } = r,
        on = spot?.kind === 'outside' && spot.name === key
      return (
        <OutsideRow
          {...{ x, on, toggle, acts }}
          task={on ? spot.task : undefined}
          busy={outside.moving.has(key)}
          problem={outside.problems.get(key)}
          project={projectOf(x.agent ?? '')}
          icon={only ? undefined : icons[x.agent ?? '']}
          motionIndex={r.motionIndex}
          open={opened.has(key)}
        />
      )
    }
    if (r.kind === 'group') return head(r)
    if (r.kind === 'over')
      return (
        <OverRow
          {...{ ...r, toggle, acts }}
          project={projectOf(r.d.agent)}
          color={only ? undefined : icons[r.d.agent ?? '']?.color}
          icon={r.d.agent ? icons[r.d.agent] : undefined}
          current={r.d.key === current}
          far={Date.now() - r.d.at > 31 * 86400000}
          show={showDone}
        />
      )
    if (r.kind === 'moreDay')
      return (
        <MoreRow
          open={!r.next}
          text={
            r.next
              ? t('common.showMore') + (r.remaining ? ' · ' + fmt.number(r.remaining) : '')
              : t('terminals.less')
          }
          toggle={() =>
            setLimits((old) => {
              const next = new Map(old)
              if (r.next) next.set(r.id, r.next)
              else next.delete(r.id)
              return next
            })
          }
        />
      )
    if (r.kind === 'rest')
      return (
        <MoreRow
          open={r.open}
          text={
            r.open
              ? t('terminals.less')
              : t(r.more ? 'terminals.moreReady' : 'terminals.showReady', { count: r.count })
          }
          toggle={() => toggle('rest')}
        />
      )
    if (r.kind === 'bring')
      return (
        <button className="slMore slAll" onClick={() => acts.bringAll(comes.map(wanted))}>
          <LogIn />
          <span className="cut">{t('terminals.bringAll')}</span>
        </button>
      )
    if (r.kind === 'none') return <p className="slNone">{t('terminals.nothingRuns')}</p>
    const project = only ? undefined : names.get(r.s.agent ?? '')?.name
    const { find } = finding,
      shown = find?.of === nameOfSource(r.s)
    return (
      <SaidRow
        {...{ s: r.s, project }}
        color={only ? undefined : icons[r.s.agent ?? '']?.color}
        current={shown}
        hit={shown ? find.hit?.id : undefined}
        open={openSaid}
      />
    )
  }

  const problem = chats.problem || earlier.problem
  const { looked = 0, total = 0, next = null } = chats.chats ?? {}
  return (
    <nav className="tmList" ref={nav} aria-label={t('terminals.sessions')} onKeyDown={key}>
      <div className="slHead">
        <SearchBox
          label={t('terminals.search')}
          placeholder={t('terminals.search')}
          value={text}
          change={setText}
          clear={() => setText('')}
        />
        <FilterMenu label={t('terminals.filter')} groups={groups} align="left" />
        {all && only && (
          <button
            className="iconBtn"
            aria-label={t('terminals.viewAll')}
            data-tip={t('terminals.viewAll')}
            onClick={all}
          >
            <Columns2 />
          </button>
        )}
        {only && (
          <button
            className="iconBtn slNew"
            aria-label={t('terminals.newSession')}
            data-tip={t('terminals.newSession')}
            onClick={() => acts.run(only)}
          >
            <Plus />
          </button>
        )}
      </div>
      <Filtered groups={groups} />
      {outside.list.length > 0 && !words.length && (
        <div className="slTabs">
          <Choices
            name="wide"
            label={t('terminals.sessions')}
            chosen={tab}
            choose={(id) => {
              setTab(id)
              view.box?.scrollTo(0, 0)
            }}
            items={[
              { id: 'here', name: t('terminals.inApp'), count: mine.all, asks: mine.waiting > 0 },
              {
                id: 'outside',
                name: t('terminals.otherWindows'),
                count: away.all,
                asks: away.waiting > 0,
              },
            ]}
          />
        </div>
      )}
      <div className="tmScroll slScroll" ref={view.setBox}>
        <div className="slTopmost">
          {rows.map((r) => r.kind === 'group' && r.key === top && head(r, true))}
        </div>
        <div className="tmRows" ref={view.setList}>
          <div />
          {rows.slice(view.from, view.to).map((r) => (
            <div className="tmLine" key={r.key} data-kind={r.kind}>
              {draw(r)}
            </div>
          ))}
          <div />
        </div>
        {filtered && !searched && !rows.length && (earlier.current || !past) && (
          <p className="slNone" role="status">
            {t('terminals.nothingFits')}{' '}
            <button type="button" className="link" onClick={() => change({})}>
              {t('terminals.clearFilters')}
            </button>
          </p>
        )}
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
        {words.length > 0 ? (
          <p className="tmQuiet" role="status">
            {!chats.searched
              ? !rows.length && t('terminals.noSession')
              : !total
                ? !chats.asking && t('terminals.noSession')
                : [
                    !rows.some((r) => r.kind !== 'group') && t('terminals.noSession'),
                    next === null
                      ? t('terminals.lookedAll', { count: total })
                      : t('terminals.looked', { count: fmt.number(looked), of: fmt.number(total) }),
                  ]
                    .filter(Boolean)
                    .join(' ')}
          </p>
        ) : null}
      </div>
      {only && (
        <div className="slFinished">
          <HandoffButton id={only} onOpen={done} />
        </div>
      )}
      {finished && (
        <div className="slFinished">
          <MoreRow
            open={finished.open}
            text={
              t(finished.open ? 'terminals.hideFinished' : 'terminals.showFinished') +
              (finished.count && !finished.open ? ' · ' + fmt.number(finished.count) : '')
            }
            toggle={() => {
              leads.current = !finished.open
              toggle(finishedId)
            }}
          />
        </div>
      )}
    </nav>
  )
}
