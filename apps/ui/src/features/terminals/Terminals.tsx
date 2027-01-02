import type { AgentTerminal, Client } from '@fledgent/contracts'
import { Columns2, LogIn, Plus, Square, SquareTerminal } from 'lucide-react'
import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { pageKey } from '../../lib/screen'
import { part } from '../../lib/part'
import { useNarrow } from '../../lib/useNarrow'
import { useWanted } from '../../lib/wanted'
import { against, factsAway, factsHere, factsStored, fitting, widened, type Filter } from './filter'
import { type Find, FindContext } from './find'
import { focusTerminal } from './focus'
import { countsOf, inOrder, outsideMood } from './list'
import { NoSession } from './NoSession'
import { beside, findWork, keyOf, moodOf, sortOf, sorts, worksOf, type Sort, type Spot } from './model'
import { OutsidePane } from './OutsidePane'
import { ownerHere, ownerOutside } from './owner'
import { Pane } from './Pane'
import { PaneTitle, PickerContext } from './Picker'
import { wide } from './room'
import { type ListHandle, SessionList } from './SessionList'
import { nameOfSource, sourceOfRun } from './source'
import { StatusLine } from './StatusLine'
import { StoredPane } from './StoredPane'
import { TaskPane } from './TaskPane'
import { Tile } from './Tile'
import { Beside, type Made, type Maker, useBeside } from './useMade'

/** With the results beside the terminal, the list needs a page that is wider than this. */
const wideWithResults = 1268

const everything: Filter = {}
const BringIn = part(() => import('./BringIn').then((m) => m.BringIn))
const OwnRunPane = part(() => import('./OwnRunPane').then((m) => m.OwnRunPane))

/**
 * Where the user works with agents: one at a time next to the list, or all side by side. Their
 * sub-agents and what they run in the background are part of both. With `agent` it is a page of
 * that project, and `ctx` has only the sessions of it, see AgentTerminals.tsx.
 */
export function Terminals({
  ctx,
  add,
  agent,
  embedded,
}: {
  embedded?: boolean
  ctx: Ctx
  add?: () => void
  agent?: string
}) {
  const { t } = useI18n()
  const { list, ready, chosen, choose, view, setView, spot } = ctx.terminals
  const [hidden, setHidden] = useState<ReadonlySet<Sort>>(new Set()),
    [finding, setFinding] = useState(false),
    [picking, pick] = useState(false),
    /** What is looked for in a conversation of this page. */
    [find, setFind] = useState<Find>()
  const some = ctx.db.agents.length > 0
  const running = list.filter((x) => !x.ended)
  const tiles = running.flatMap((x) => [
    { sort: 'session' as const, x, work: undefined },
    ...worksOf(x).flatMap((work) => {
      const sort = sortOf(work.kind)
      return sort ? [{ sort, x, work }] : []
    }),
  ])
  const count = (sort: Sort) => tiles.filter((tile) => tile.sort === sort).length
  const all = !embedded && view === 'all' && tiles.length > 1
  const shown = tiles.filter(({ sort }) => !hidden.has(sort))
  const rows = useRef<ListHandle>(null)
  // In the grid only running sessions are visible, so the keyboard goes to one of those.
  const seen = all ? running : list
  const [kept, keep] = useState<{ agent?: string; filter: Filter; list?: boolean }>({ filter: {} })
  // What was chosen on the page of one project says nothing about another one.
  const filter = kept.agent === agent ? kept.filter : everything
  const narrowTo = useCallback((filter: Filter) => keep({ agent, filter }), [agent])
  const fits = useMemo(() => fitting(filter), [filter])
  const active = seen.some((x) => x.id === chosen)
    ? chosen
    : (seen.find((x) => fits(factsHere(x))) ?? seen[0])?.id

  const x = list.find((x) => x.id === active)
  const source = sourceOf(all ? undefined : spot, x),
    named = source && nameOfSource(source)
  const owner =
    all || spot?.kind === 'task'
      ? undefined
      : spot?.kind === 'stored'
        ? keyOf(spot.session)
        : spot?.kind === 'outside'
          ? spot.task
            ? undefined
            : spot.name
          : active
  const results = useBeside(owner, embedded),
    page = useRef<HTMLDivElement>(null),
    /** The terminal needs the room, so the list opens from the name of the session. */
    narrow = useNarrow(page, results.open || results.task ? wideWithResults : wide)
  const looks = useMemo(() => ({ find, set: setFind }), [find])
  // Whoever goes to another session starts anew when they come back.
  useEffect(() => setFind((old) => (old?.of === named ? old : undefined)), [named])
  // It comes after the line above, which would forget it.
  useWanted('said', (find) => {
    setView('one')
    setFind(find)
  })
  useWanted('member', ({ id, list }) => {
    setView('one')
    keep({ agent, filter: { member: id }, list })
  })
  // A new session, or one that was found elsewhere, must not be missing in the list.
  useEffect(() => {
    const other = spot?.kind === 'outside' && ctx.outside.list.find((x) => keyOf(x) === spot.name)
    const facts =
      spot?.kind === 'stored'
        ? factsStored(spot.session)
        : other
          ? factsAway(other)
          : x && spot?.kind !== 'outside' && factsHere(x)
    const no = facts ? against(filter, facts) : []
    if (no.length) narrowTo(widened(filter, no))
  }, [active, spot])

  // The list is done as soon as something else is on the page, or when it has its own place.
  useEffect(() => pick(false), [all, narrow, active, spot])
  // Whoever asks for all sessions of a member wants to see them, also where the list has to open.
  useEffect(() => {
    if (kept.list && narrow) pick(true)
  }, [kept])
  // A new view has the same terminals, so the keyboard goes back to the one that had it.
  useEffect(focusTerminal, [all, spot, !find])
  // A page without a terminal leaves the keyboard on the button that opens the list again.
  const picked = useRef(picking)
  useEffect(() => {
    if (picked.current && !picking && document.activeElement === document.body)
      page.current!.querySelector<HTMLElement>('.tmPick > button')?.focus()
    picked.current = picking
  }, [picking])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (embedded && !page.current?.contains(document.activeElement)) return
      const inside = document.activeElement?.closest('.terminalBox')
      // Keep plain Ctrl+F for the terminal client. Cmd+F always searches the session.
      const finds =
        e.code === 'KeyF' && !e.altKey && (e.metaKey || (e.ctrlKey && (e.shiftKey || !inside)))
      if (!(finds || pageKey(e)) || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      if (finds) {
        if (!named) return
        if (all) setView('one')
        const field = page.current?.querySelector<HTMLInputElement>('.tmFindIn input')
        if (field) {
          field.focus()
          field.select()
          return
        }
        return setFind({ of: named, text: '' })
      }
      if (embedded) return
      if (e.key === 'F6') {
        const typing = document.activeElement?.closest('.terminalBox, .tmTalk')
        if (!typing) return focusTerminal()
        return narrow && !all ? pick(true) : rows.current?.focus()
      }
      const next = beside(
        all ? seen : inOrder(seen.filter((x) => fits(factsHere(x)))),
        active,
        e.key === 'ArrowDown' ? 1 : -1,
      )
      if (next) choose(next)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [list, active, all, named, narrow, fits])

  // One with a copy in the app goes on there, so nothing waits to be brought in.
  const others = ctx.outside.list.filter((x) => !x.copy).length
  // A session can also come before its project, which moving then adds.
  const bring = (
    <button
      className="btn"
      aria-label={t('terminals.bringIn')}
      data-tip={t('terminals.bringIn')}
      data-when="icon"
      onClick={() => setFinding(true)}
    >
      <LogIn />
      <span>{t('terminals.bringIn')}</span>
      {others > 0 && <em className="count">{others}</em>}
    </button>
  )
  const empty = (
    <div className="blank">
      <SquareTerminal />
      <h2>{t('terminals.emptyTitle')}</h2>
      <p>{t(some ? 'terminals.emptyBody' : 'terminals.addFirst')}</p>
      <div className="flex">
        <button className="btn primary" onClick={some ? () => ctx.run() : add}>
          <Plus />
          {t(some ? 'terminals.newSession' : 'app.addAgent')}
        </button>
        {!others && bring}
      </div>
    </div>
  )
  function leave() {
    pick(false)
    focusTerminal()
  }
  const sessions = (
    <SessionList
      ctx={ctx}
      ref={rows}
      agent={agent}
      filter={filter}
      narrow={narrowTo}
      all={tiles.length > 1 ? () => setView('all') : undefined}
      done={narrow ? leave : undefined}
    />
  )
  /** How the sessions are doing that are not on the page. */
  const away = countsOf([
    ...list.filter((other) => other !== x || (spot && spot.kind !== 'task')).map(moodOf),
    ...ctx.outside.list
      .filter((other) => spot?.kind !== 'outside' || spot.name !== keyOf(other))
      .map(outsideMood),
  ])
  const picker = !embedded &&
    narrow && {
      ...{ open: picking, show: pick, list: sessions },
      counts: { ...away, all: list.length + ctx.outside.list.length },
    }
  return (
    <FindContext value={looks}>
      <div className="tmPage" data-finding={!!find && !find.jumpOnly} ref={page}>
        {/* A project says most of this around the page, and its list has the rest. A terminal needs the room. */}
        {(!agent || all) && (
          <PageBar
            title={agent ? undefined : t('app.page_terminals')}
            facts={<StatusLine ctx={ctx} agent={agent} />}
          >
            {tiles.length > 1 && (
              <Choices
                label={t('terminals.view')}
                chosen={all}
                choose={(all) => setView(all ? 'all' : 'one')}
                items={[
                  { id: false, icon: Square, name: t('terminals.viewOne') },
                  { id: true, icon: Columns2, name: t('terminals.viewAll') },
                ]}
              />
            )}
            {!agent && (!!list.length || others > 0) && bring}
            {!agent && !!list.length && (
              <ToolButton
                main
                icon={Plus}
                name={t('terminals.newSession')}
                onClick={() => ctx.run(list.find((x) => x.id === chosen)?.agent || undefined)}
              />
            )}
          </PageBar>
        )}
        {all ? (
          <>
            {tiles.length > running.length && (
              <div className="tmSorts" role="group" aria-label={t('terminals.show')}>
                {sorts.map(
                  (sort) =>
                    count(sort) > 0 && (
                      <button
                        key={sort}
                        aria-pressed={!hidden.has(sort)}
                        onClick={() =>
                          setHidden((old) => {
                            const next = new Set(old)
                            if (!next.delete(sort)) next.add(sort)
                            return next
                          })
                        }
                      >
                        {t(`terminals.sort_${sort}`)}
                        <em>{count(sort)}</em>
                      </button>
                    ),
                )}
              </div>
            )}
            <div className="tmGrid" data-count={shown.length}>
              {shown.map(({ x, work }) => (
                <Tile key={x.id + (work?.id ?? '')} keep={!work && x.id === active}>
                  {() =>
                    work ? (
                      <TaskPane
                        owner={ownerHere(ctx.terminals, x)}
                        work={work}
                        enlarge={() => {
                          ctx.terminals.look({ kind: 'task', terminal: x.id, id: work.id })
                          setView('one')
                        }}
                      />
                    ) : x.run ? (
                      <OwnRunPane
                        ctx={ctx}
                        x={x}
                        run={x.run}
                        agent={agent}
                        active={x.id === active}
                        enlarge={() => {
                          choose(x.id)
                          setView('one')
                        }}
                      />
                    ) : (
                      <Beside
                        ctx={ctx}
                        of={{
                          agent: x.agent,
                          terminal: x,
                          session: x.resume ? { client: x.client, key: x.resume } : undefined,
                          working: false,
                        }}
                        state={results}
                        enlarge={() => {
                          choose(x.id)
                          setView('one')
                        }}
                      >
                        {(made, enlarge) => (
                          <Pane
                            ctx={ctx}
                            x={x}
                            agent={agent}
                            active={x.id === active}
                            enlarge={enlarge}
                            made={made}
                          />
                        )}
                      </Beside>
                    )
                  }
                </Tile>
              ))}
            </div>
          </>
        ) : list.length || agent || others || spot ? (
          <PickerContext value={picker || undefined}>
            <div className="tmSplit" data-narrow={embedded || narrow}>
              {!embedded && !narrow && sessions}
              <Main ctx={ctx} agent={agent} x={x} empty={empty} results={results} />
            </div>
          </PickerContext>
        ) : (
          // Until the first answer it is not known whether there are any.
          ready && <div className="tmAlone">{empty}</div>
        )}
        {finding && <BringIn ctx={ctx} close={() => setFinding(false)} />}
      </div>
    </FindContext>
  )
}

/** The part of a session that the user has chosen. */
const partOf = (spot: Spot | undefined, x: AgentTerminal) =>
  spot?.kind === 'task' && spot.terminal === x.id ? spot.id : undefined

/** The conversation that is on the page, if its client has told which one it is. */
function sourceOf(spot: Spot | undefined, x: AgentTerminal | undefined) {
  if (spot?.kind === 'stored') return spot.session
  if (spot?.kind === 'outside') {
    const [client, key] = spot.name.split(':') as [Client, string]
    return { client, key, task: spot.task }
  }
  if (x?.run) return sourceOfRun(x.run, partOf(spot, x))
  if (!x?.resume) return
  return { client: x.client, key: x.resume, task: spot?.kind === 'task' ? spot.id : undefined }
}

/** The chosen session, or what the user looks at in place of it. */
function Main({
  ctx,
  agent,
  x,
  empty,
  results,
}: {
  ctx: Ctx
  agent?: string
  x?: AgentTerminal
  /** Shown when there is nothing to choose. */
  empty: ReactNode
  results: ReturnType<typeof useBeside>
}) {
  const { spot } = ctx.terminals
  const beside = (of: Maker, pane: (made?: Made) => ReactNode) => (
    <Beside ctx={ctx} of={of} state={results}>
      {pane}
    </Beside>
  )
  if (spot?.kind === 'outside') {
    const other = ctx.outside.list.find((s) => keyOf(s) === spot.name)
    const part = other && spot.task ? findWork(other, spot.task) : undefined
    if (other && part)
      return <TaskPane key={part.id} owner={ownerOutside(ctx.terminals, other)} work={part} />
    if (other) {
      const { client, key, agent } = other
      return beside({ agent, session: { client, key }, working: other.state === 'working' }, (made) => (
        <OutsidePane key={spot.name} ctx={ctx} x={other} made={made} />
      ))
    }
  }
  if (spot?.kind === 'stored') {
    const { session: s } = spot,
      { client, key } = s
    // A search also finds sessions of other projects.
    const of = { agent: s.agent ?? spot.agent, session: { client, key }, working: false }
    return beside(of, (made) => <StoredPane key={keyOf(s)} ctx={ctx} agent={agent} s={s} made={made} />)
  }
  if (!x)
    return (
      ctx.terminals.ready && <Bare>{agent ? <NoSession start={() => ctx.run(agent)} /> : empty}</Bare>
    )
  const at = partOf(spot, x)
  if (x.run) return <OwnRunPane key={x.id} ctx={ctx} agent={agent} x={x} run={x.run} at={at} active />
  // It is gone when its session has ended. Then the terminal says so.
  const work = at ? findWork(x, at) : undefined
  if (work) return <TaskPane key={work.id} owner={ownerHere(ctx.terminals, x)} work={work} />
  const session = x.resume ? { client: x.client, key: x.resume } : undefined
  return beside({ agent: x.agent, session, working: moodOf(x) === 'working', terminal: x }, (made) => (
    <Pane key={x.id} ctx={ctx} agent={agent} x={x} active made={made} />
  ))
}

/** Without a session, the way to those in other windows and to earlier ones has to stay. */
function Bare({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  if (!useContext(PickerContext)) return children
  return (
    <section className="tmPane" aria-label={t('terminals.sessions')}>
      <header>
        <PaneTitle
          mark={
            <span className="tmMark" aria-hidden="true">
              <SquareTerminal />
            </span>
          }
          title={t('terminals.chooseOne')}
        />
      </header>
      {children}
    </section>
  )
}
