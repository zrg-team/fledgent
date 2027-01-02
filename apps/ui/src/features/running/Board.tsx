import type {
  Live,
  LiveBuilds,
  LiveContainers,
  LiveService,
  LiveSource,
  LiveTree,
} from '@fledgent/contracts'
import { ChevronDown } from 'lucide-react'
import { memo, useCallback, useLayoutEffect, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { keyOf, type CanvasBoard, type Link } from '../../components/canvas/board'
import { Canvas } from '../../components/canvas/Canvas'
import type { Flow } from '../../components/canvas/Lights'
import { port, useAwake, usePorts, useStill } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { useShared } from '../../lib/useSteady'
import { connected } from '../overview/model'
import { Empty } from './Empty'
import { AskPopover } from './asks/AskPopover'
import { useShown, type Asking } from './asks/useAsking'
import type { Usual } from './effort'
import { groupSessions, morePort, rowOf, treePort, type Row } from './groups'
import type { Session, Task } from './model'
import { hasBuilds } from './builds'
import { BuildsNode } from './BuildsNode'
import { ContainersNode } from './ContainersNode'
import {
  buildsPort,
  containersPort,
  filesPort,
  serversPort,
  sourcePort,
  taskPort,
  type Open,
  type Selection,
} from './nodes'
import type { Matches } from './RunningSearch'
import { MatchPopover } from './MatchPopover'
import { Outside } from './Outside'
import { PlaceHead, Places } from './Places'
import { ServicesNode } from './ServicesNode'
import { SessionCard } from './SessionCard'
import { openFiles, type Uncommitted } from './source'
import { SourceNode } from './SourceNode'
import { FilesNode, ServersNode } from './QuietNodes'
import { TaskNode } from './TaskNode'

type Props = {
  ctx: Ctx
  empty: boolean
  news: {
    live: Live
    sessions: Session[]
    containers?: LiveContainers
    builds?: LiveBuilds
    services: LiveService[]
    source?: LiveSource
  }
  usual?: Usual
  board: CanvasBoard
  sel?: Selection
  matches?: Matches
  asking: Asking
  open: Open
}

const asks: Task['kind'][] = ['agent', 'question', 'workflow']

function chosenPort(sel?: Selection) {
  if (!sel) return ''
  if (sel.pane === 'session') return sel.id
  if (sel.pane === 'task') return taskPort(sel.session, sel.id)
  if (sel.pane === 'files' || sel.pane === 'file') return filesPort(sel.session)
  if (sel.pane === 'servers') return serversPort(sel.session)
  if (sel.pane === 'tree') return treePort(sel.id)
  if (sel.pane === 'container') return containersPort
  if (sel.pane === 'build') return buildsPort
  if (sel.pane === 'commit' || sel.pane === 'sourceFile') return sourcePort
  return sel.pane
}

/** The project feeds the host applications. Each session appears once, inside its actual checkout. */
export const Board = memo(function Board({
  ctx,
  empty,
  news,
  usual,
  board,
  sel,
  matches,
  asking,
  open,
}: Props) {
  const { t } = useI18n()
  const { root } = ctx.a
  const clients = useShared(connected(ctx.a))
  const [folded, fold] = useState('')
  const list = clients.join()
  const collapsed = !!list && list === folded
  const toggleClients = useCallback(() => fold((old) => (old === list ? '' : list)), [list])
  const { live, sessions: all, containers, builds, services, source } = useStill(board, news)
  // The current result may be a task that started after its row went off screen.
  const owner = matches?.current?.session
  const refresh = useCallback((s: Session) => !!s.ended || s.id === owner, [owner])
  const sessions = useAwake(board, all, refresh)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = useCallback(
    (id: string, on: boolean) =>
      setExpanded((old) => {
        const next = new Set(old)
        if (on) next.add(id)
        else next.delete(id)
        return next
      }),
    [],
  )
  // Counts and ownership still follow sessions that are outside the viewport.
  const selected = sel?.pane === 'session' ? sel.id : sel && 'session' in sel ? sel.session : undefined
  // A broad query must not open hundreds of cards. Always include the current result.
  const { wish } = asking
  const reveal = useMemo(() => {
    if (!matches) return wish && { owners: new Set([wish.id]), tasks: new Set<string>() }
    const owners = new Set<string>()
    const tasks = new Set<string>()
    const { hits, current } = matches
    for (const hit of hits) {
      if (!hit.session || (hits.length > 10 && hit !== current)) continue
      owners.add(hit.session)
      if (hit.task) tasks.add(hit.session)
    }
    return { owners, tasks }
  }, [matches, wish])
  const groups = useMemo(
    () => groupSessions(all, live.trees, t, expanded, selected, reveal?.owners),
    [all, live.trees, t, expanded, selected, reveal],
  )
  const hosts = useShared(groups.hosts)
  const places = useShared(groups.places)
  // How much of the work of each session is not committed yet.
  const uncommitted = useShared(useMemo(() => openFiles(source, all), [source, all]))
  const task = sel?.pane === 'task' ? sel : undefined
  const rows = useShared(
    useMemo(() => {
      const byId = new Map(sessions.map((s) => [s.id, s]))
      return places.flatMap((place) =>
        place.sessions.map((id) =>
          rowOf(
            byId.get(id)!,
            expanded.has(id) || !!reveal?.tasks.has(id),
            id === task?.session ? task.id : undefined,
            !!uncommitted[id],
          ),
        ),
      )
    }, [sessions, places, expanded, task, reveal, uncommitted]),
  )
  const byId = useMemo(() => new Map(rows.map((row) => [row.s.id, row])), [rows])
  // Meter values, titles and clocks do not change the graph. ResizeObserver handles size changes.
  const shape = useMemo(
    () =>
      JSON.stringify(
        rows.map(({ s, shown, to }) => [
          s.id,
          to,
          shown.map(({ kids }) => kids.map(({ task }) => task.id)),
        ]),
      ),
    [rows],
  )
  const boxes = !!containers?.containers.length
  const runs = hasBuilds(builds)
  const hasSource = !!source?.system
  const others = [!!live.programs.length, boxes, runs, !!services.length, hasSource]
  usePorts(board, chosenPort(sel), shape, hosts, places, list, collapsed, ...others)
  useLayoutEffect(() => {
    board.pointing.filter(
      matches?.hits.map((hit) => hit.id),
      matches?.current?.id,
    )
  }, [board, matches])
  useLayoutEffect(() => {
    if (matches?.current) board.show(matches.current.id)
  }, [board, matches?.current?.id])
  useLayoutEffect(() => {
    if (wish) board.show(wish.id)
  }, [board, wish])
  const flow = useMemo(() => {
    const map = new Map<string, Flow>()
    for (const { s, shown } of rows) {
      if (s.state !== 'working' || s.ended) continue
      const out = s.doing?.act === 'edit' || s.doing?.act === 'run'
      const host = groups.sources.get(s.id)!
      map.set('folder-' + host.id, 'on')
      map.set(host.id + '-' + s.id, out ? 'back' : 'on')
      for (const { task, kids } of shown) {
        const to = taskPort(s.id, task.id)
        if (task.ended) continue
        if (asks.includes(task.kind)) map.set(s.id + '-' + to, 'on')
        if (task.kind === 'command' || task.kind === 'monitor') map.set(s.id + '-' + to, 'back')
        for (const k of kids) if (!k.task.ended) map.set(to + '-' + taskPort(s.id, k.task.id), 'on')
      }
    }
    return (link: Link) => map.get(keyOf(link))
  }, [rows, groups])

  const current = matches?.current
  const reading =
    sel &&
    'match' in sel &&
    sel.match &&
    chosenPort(sel) === current?.id &&
    current.message?.hits.includes(sel.match.hit)
  // A search is what the user does now. A question that they ask for comes before it.
  const shown = useShown(board, asking)
  const finds = matches && current && !reading && !(shown && shown.id === wish?.id)
  const overlay = finds ? (
    <MatchPopover
      key={JSON.stringify([matches.query, current.id])}
      {...{ board, current, open }}
      rows={matches.rows}
      conversations={matches.conversations}
      showConversation={() => matches.choose(matches.hits[0].id)}
    />
  ) : (
    shown && <AskPopover key={shown.asks.id} s={shown} {...{ asking, board, open }} />
  )
  return (
    <Canvas board={board} label={t('running.region')} name="rnBoard" flow={flow} overlay={overlay}>
      <Places
        {...{ ctx, clients, collapsed, live, hosts, containers, builds, services, source, open }}
        toggle={toggleClients}
        sessions={all}
      />
      <div className="rnGroups">
        {empty && <Empty ctx={ctx} />}
        {hasSource && (
          <SourceNode {...{ root, port, open }} seen={source} sessions={all} runs={builds?.runs} />
        )}
        {places.map((place) => (
          <section key={place.id} className="rnGroup">
            <PlaceHead {...{ place, root, open }} branch={live.branch} />
            <div className="rnRows">
              {place.sessions.map((id) => (
                <SessionRow
                  key={id}
                  row={byId.get(id)!}
                  host={groups.sources.get(id)!.name}
                  {...{ root, usual, open, toggle }}
                  ask={asking.show}
                  trees={live.trees}
                  uncommitted={uncommitted[id]}
                />
              ))}
            </div>
            {place.tree && place.linked.length > 0 && (
              <button
                className="rnMore rnShowSessions"
                {...port(place.id + '/:linked', '', place.linked.join('\n'))}
                data-bounds
                onClick={() => open({ pane: 'tree', id: place.tree!.id })}
              >
                {t('running.linkedTasks', { count: place.linked.length })}
              </button>
            )}
            {!!place.more && (
              <button
                className="rnMore rnShowSessions"
                {...port(morePort(place.id))}
                data-bounds
                aria-expanded={place.expanded}
                onClick={() => toggle(place.id, !place.expanded)}
              >
                <ChevronDown />
                {place.expanded ? t('terminals.less') : t('running.showSessions', { count: place.more })}
              </button>
            )}
          </section>
        ))}
        {runs && <BuildsNode seen={builds!} port={port} open={open} />}
        {boxes && <ContainersNode seen={containers} port={port} open={open} />}
        {services.length > 0 && <ServicesNode list={services} port={port} open={open} />}
        {live.programs.length > 0 && <Outside live={live} port={port} open={open} />}
      </div>
    </Canvas>
  )
})

const SessionRow = memo(function SessionRow({
  row,
  host,
  root,
  trees,
  usual,
  open,
  toggle,
  ask,
  uncommitted,
}: {
  row: Row
  host: string
  root: string
  trees: LiveTree[]
  usual?: Usual
  open: Open
  toggle: (id: string, on: boolean) => void
  ask: (id: string) => void
  uncommitted?: Uncommitted
}) {
  const { t } = useI18n()
  const { s, to, shown, more, expanded, hasServers } = row
  return (
    <div className="rnRow" data-ended={!!s.ended} data-move={s.id} data-loose>
      <SessionCard {...{ s, host, root, usual, to, port, open, ask, trees }} />
      {to && (
        <div className="rnBranches">
          {shown.map(({ task, kids }) => (
            <div
              className="rnBranch"
              key={task.id}
              data-kids={kids.length > 0}
              data-move={taskPort(s.id, task.id)}
              data-loose
            >
              <TaskNode
                session={s.id}
                task={task}
                kids={kids.map((k) => taskPort(s.id, k.task.id)).join(' ')}
                {...{ trees, port, open }}
              />
              {kids.length > 0 && (
                <div className="rnKids">
                  {kids.map((k) => (
                    <TaskNode
                      key={k.task.id}
                      session={s.id}
                      task={k.task}
                      depth={k.depth}
                      {...{ trees, port, open }}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
          {!!more && (
            <button
              className="rnMore"
              {...port(morePort(s.id))}
              aria-expanded={expanded}
              onClick={() => {
                if (row.selectedBeyondLimit) open({ pane: 'session', id: s.id })
                toggle(s.id, !expanded)
              }}
            >
              <ChevronDown />
              {expanded ? t('terminals.less') : t('running.showTasks', { count: more })}
            </button>
          )}
          {(s.files.length > 0 || uncommitted) && <FilesNode {...{ s, port, open, uncommitted }} />}
          {hasServers && <ServersNode s={s} port={port} open={open} />}
        </div>
      )}
    </div>
  )
})
