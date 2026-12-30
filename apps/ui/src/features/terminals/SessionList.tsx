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
import { Notice } from '../../components/Notice'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { useRows } from '../../lib/useRows'
import { save, saved } from '../../lib/saved'
import { useSame, useShared } from '../../lib/useSteady'
import { HandoffButton } from '../tasks/HandoffButton'
import { nameOfSource } from './source'
import { FindContext } from './find'
import { fold, useClosed } from './Fold'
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
  all,
  done,
}: {
  ctx: Ctx
  ref: Ref<ListHandle>
  agent?: string
  /** Shows them side by side. Absent when there is only one. */
  all?: () => void
  /** It is a popover, and something was chosen in it. */
  done?: () => void
}) {
  const { t, fmt } = useI18n()
  const { terminals, outside } = ctx,
    { list, chosen, fresh, spot } = terminals
  const acts = useActs(ctx, done),
    closed = useClosed(),
    finding = useContext(FindContext)
  const [text, setText] = useState(''),
    /** The sessions that show everything they run and have run. */
    [opened, setOpened] = useState<ReadonlySet<string>>(
      () => new Set(saved(place) === 'open' ? [finishedId] : []),
    ),
    [top, setTop] = useState<string>(),
    [picked, setTab] = useState<ListTab>(spot?.kind === 'outside' ? 'outside' : 'here')
  // The last one there can end or come over while the tab is open.
  const tab = outside.list.length ? picked : 'here'
  const words = useMemo(() => wordsOf(text), [text])
  const names = useMemo(() => new Map(ctx.db.agents.map((a) => [a.id, a])), [ctx.db.agents])

  const icons = useShared(
    useMemo(
      () => Object.fromEntries(ctx.db.agents.map((a, n) => [a.id, a.icon ?? defaultIcon(n)])),
      [ctx.db.agents],
    ),
  )

  // Those above are in their own part of the list. One that ends or moves changes this part.
  const taken = useSame(
    useMemo(
      () => [
        ...list.flatMap((x) => (x.resume ? [keyOf({ client: x.client, key: x.resume })] : [])),
        ...outside.list.map(keyOf),
      ],
      [list, outside.list],
    ),
  )
  const above = useMemo(() => new Set(taken), [taken])
  const earlier = useEarlier(only, text, taken.join())
  const chats = useChats(text, only)
  const current =
    spot?.kind === 'outside'
      ? spot.name
      : spot?.kind === 'stored'
        ? 'earlier:' + spot.session.id
        : chosen
  const searched = words.length > 0,
    lists = !!only || searched || opened.has(finishedId)
  const live = useMemo(
    () =>
      liveRows({ list, names, closed, opened, fresh, words, tab, current, only, outside: outside.list }),
    [list, names, closed, opened, fresh, words, tab, current, only, outside.list],
  )
  // A session that works changes every second. What is over does not, and there can be thousands of them.
  const ended = useShared(useMemo(() => list.filter((x) => x.ended), [list]))
  const old = useMemo(
    // Until the other windows were looked at, one that runs could belong to them.
    () => earlier.found?.list.filter((s) => !above.has(keyOf(s)) && (!s.runs || outside.ready)),
    [earlier.found, above, outside.ready],
  )
  const over = useMemo(() => doneOf(ended, old, words, names), [ended, old, words, names])
  const days = useMemo(() => daysOf(over, !searched), [over, searched])
  const read = earlier.found?.list.length ?? 0,
    whole = !!earlier.found && read >= earlier.found.total,
    follows = live.length > 0
  const past = useMemo(
    () => (lists ? dayRows(days, { closed, opened, current, searched, whole, follows }) : []),
    [lists, days, closed, opened, current, searched, whole, follows],
  )
  const said = chats.searched ? chats.chats?.list : undefined
  const rows = useMemo<ListRow[]>(
    () => [
      ...live,
      ...past,
      ...(chats.searched ? saidRows(said ?? [], !live.length && !past.length) : []),
    ],
    [live, past, said, chats.searched],
  )
  /** So many are over. Unknown until they were counted. */
  const count = earlier.found && earlier.found.total - read + over.length
  const finished = !only && !searched && count !== 0 && { open: lists, count }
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
  // A session that opens on the page can be in the other tab.
  const shows = useRef(current)
  useEffect(() => {
    if (shows.current === current) return
    shows.current = current
    // One that is over is below both.
    const over = spot?.kind === 'stored' || (!spot && list.find((x) => x.id === chosen)?.ended)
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
  const how = useRef({ list, outside, only, text, finding, acts })
  how.current = { list, outside, only, text, finding, acts }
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
          icon={only ? undefined : icons[x.agent]}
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
          current={r.d.key === current}
          far={Date.now() - r.d.at > 31 * 86400000}
          show={showDone}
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
