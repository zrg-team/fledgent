import type { Hit, SearchedSession, StoredSession } from '@fledgent/contracts'
import { wordsOf } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { LoaderCircle } from 'lucide-react'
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
import { Notice } from '../../components/Notice'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { useRows } from '../../lib/useRows'
import { nameOfSource } from './source'
import { FindContext } from './find'
import { fold, useClosed } from './Fold'
import { guessRow, listRows, type ListRow } from './list'
import { keyOf } from './model'
import { OutsideRow, wanted } from './OutsideRow'
import { PartRow } from './PartRow'
import { SessionRow } from './SessionRow'
import { SaidRow, StoredRow } from './StoredRow'
import { useActs } from './useActs'
import { useChats } from './useChats'
import { useEarlier } from './useEarlier'

/** What the keys of the page do, see Terminals.tsx. */
const keys = [
  ['terminals.keysNext', 'Ctrl', 'Shift', '↓'],
  ['terminals.keysFind', 'Ctrl', 'Shift', 'F'],
  ['terminals.keysList', 'F6'],
] as const
/** More is read when less than this many pixels are left. */
const soon = 1500

/** What the arrow keys go through. */
const stops = 'input, :is(.tmFold, .tmRow, .tmWork, .tmMore, .tmPlace):not(:disabled)'

/** Puts the keyboard on the session that is shown, wherever it is in the list. */
export type ListHandle = { focus: () => void }

/**
 * All sessions, by project, and those in other windows. With `agent` the list has only this
 * project, and also its sessions of earlier days. The field above it finds sessions by their name
 * and by what was said in them. Only the rows that can be seen are on the page.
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
    [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const words = useMemo(() => wordsOf(text), [text])
  const names = useMemo(() => new Map(ctx.db.agents.map((a) => [a.id, a])), [ctx.db.agents])

  // Those above are in their own part of the list. One that ends or moves changes this part.
  const above = useMemo(
    () =>
      new Set([
        ...list.flatMap((x) => (x.resume ? [keyOf({ client: x.client, key: x.resume })] : [])),
        ...outside.list.map(keyOf),
      ]),
    [list, outside.list],
  )
  const early = !!only && (words.length > 0 || !closed.has('own:earlier'))
  const earlier = useEarlier(early ? only : undefined, text, [...above].join())
  const chats = useChats(text, only)
  const rows = useMemo(() => {
    // Until the other windows were looked at, one that runs could belong to them.
    const old = earlier.found?.list.filter((s) => !above.has(keyOf(s)) && (!s.runs || outside.ready))
    return listRows({
      ...{ list, names, closed, words, chosen, spot, only, outside: outside.list },
      earlier: only && (old?.length || !early) ? (old ?? []) : undefined,
      said: chats.searched ? (chats.chats?.list ?? []) : undefined,
    })
  }, [
    ...[list, names, closed, words, chosen, spot, only, outside.list, outside.ready],
    ...[above, early, earlier.found, chats.searched, chats.chats],
  ])
  const lines = useMemo(() => rows.map((r) => r.key), [rows])
  const view = useRows(lines, (i) => guessRow(rows[i]!), {
    changed(view) {
      if (view.left().end > soon) return
      if (chats.searched) chats.more()
      else if (early) earlier.more()
    },
  })

  const current =
    spot?.kind === 'outside'
      ? spot.name
      : spot?.kind === 'stored'
        ? 'earlier:' + spot.session.id
        : chosen
  // Whoever goes to a session in a closed project wants to see where it is.
  const before = useRef(chosen)
  useEffect(() => {
    if (before.current === chosen) return
    before.current = chosen
    const x = list.find((x) => x.id === chosen)
    if (x) fold(only ? 'own:here' : x.agent, true)
  }, [chosen])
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
      nav.current!.querySelector<HTMLElement>('.tmRow')?.click()
    }
  }
  useImperativeHandle(ref, () => ({
    focus() {
      asked.current = true
      const holds = rows.find((r) => r.kind === 'part' && r.holds)?.key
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

  function draw(r: ListRow) {
    if (r.kind === 'here') {
      const { x } = r,
        on = x.id === chosen && (!spot || spot.kind === 'task')
      return (
        <SessionRow
          {...{ x, on, toggle, acts }}
          // The questions of a run have no rows of their own here.
          current={on && (!spot || !!x.run)}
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
          open={opened.has(key)}
        />
      )
    }
    if (r.kind === 'part') {
      const about = names.get(r.agent ?? '')
      const able =
        r.part === 'outside'
          ? outside.list.filter((x) => !x.waits && !x.copy && !outside.moving.has(keyOf(x)))
          : []
      return (
        <PartRow
          {...{ ...r.counts, acts }}
          id={r.id}
          part={r.part}
          agent={r.agent}
          name={about?.name}
          open={r.open}
          holds={r.holds}
          fixed={words.length > 0}
          busy={
            r.part === 'said'
              ? chats.asking
              : r.part === 'earlier' && early && !earlier.found && !earlier.problem
          }
          side={r.part === 'here' ? all : undefined}
          bring={able.length > 1 && r.open ? () => outside.bringAll(able.map(wanted)) : undefined}
        />
      )
    }
    const project = only ? undefined : names.get(r.s.agent ?? '')?.name
    if (r.kind === 'earlier')
      return (
        <StoredRow
          {...{ s: r.s, project }}
          current={spot?.kind === 'stored' && keyOf(spot.session) === keyOf(r.s)}
          open={openStored}
        />
      )
    const { find } = finding,
      shown = find?.of === nameOfSource(r.s)
    return (
      <SaidRow
        {...{ s: r.s, project }}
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
      <SearchBox
        label={t('terminals.search')}
        placeholder={t('terminals.search')}
        value={text}
        change={setText}
        clear={() => setText('')}
      />
      <div className="tmScroll" ref={view.setBox}>
        <div className="tmRows" ref={view.setList}>
          <div />
          {rows.slice(view.from, view.to).map((r) => (
            <div
              className="tmLine"
              key={r.key}
              data-kind={r.kind}
              data-close={(r.kind === 'part' && r.close) || undefined}
            >
              {draw(r)}
            </div>
          ))}
          <div />
        </div>
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
        {words.length > 0 ? (
          <p className="tmQuiet" role="status">
            {chats.asking && <LoaderCircle className="turning" size={13} />}
            {!chats.searched
              ? !rows.length && t('terminals.noSession')
              : !total
                ? !chats.asking && t('terminals.noSession')
                : [
                    !rows.some((r) => r.kind !== 'part') && t('terminals.noSession'),
                    next === null
                      ? t('terminals.lookedAll', { count: total })
                      : t('terminals.looked', { count: fmt.number(looked), of: fmt.number(total) }),
                  ]
                    .filter(Boolean)
                    .join(' ')}
          </p>
        ) : (
          !done && (
            <footer>
              <p>{t('terminals.keepRunning')}</p>
              <dl>
                {keys.map(([name, ...parts]) => (
                  <div key={name}>
                    <dt>{t(name)}</dt>
                    <dd>
                      {parts.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </footer>
          )
        )}
      </div>
    </nav>
  )
}
