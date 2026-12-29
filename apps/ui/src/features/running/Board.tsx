import type { Live } from '@fledgent/contracts'
import { useMemo } from 'react'
import type { CanvasBoard, Link } from '../../components/canvas/board'
import { Canvas } from '../../components/canvas/Canvas'
import { usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import type { Usual } from './effort'
import { Lights, type Flow } from './Lights'
import { branches, places, servers, type Place, type Session, type Task } from './model'
import { filesPort, serversPort, taskPort, type Open, type Selection } from './nodes'
import { Outside } from './Outside'
import { Places } from './Places'
import { SessionCard } from './SessionCard'
import { FilesNode, ServersNode } from './QuietNodes'
import { TaskNode } from './TaskNode'

type Props = {
  agent: string
  root: string
  live: Live
  sessions: Session[]
  usual?: Usual
  board: CanvasBoard
  /** The node whose details are open. */
  sel?: Selection
  open: Open
}

/** They were asked for something, so light runs to them. */
const asks: Task['kind'][] = ['agent', 'question', 'workflow']

function chosenPort(sel: Selection | undefined, where: Place[]) {
  if (!sel) return ''
  if (sel.pane === 'session') return sel.id
  if (sel.pane === 'task') return taskPort(sel.session, sel.id)
  if (sel.pane === 'files' || sel.pane === 'file') return filesPort(sel.session)
  if (sel.pane === 'servers') return serversPort(sel.session)
  if (sel.pane === 'tree') return where.find((p) => p.tree?.id === sel.id)?.port ?? ''
  return sel.pane
}

/**
 * Folder and worktrees, the sessions in them, and what each session runs. A session that is dragged
 * takes along what it runs, and so does a sub-agent or a workflow.
 */
export function Board({ agent, root, live, sessions, usual, board, sel, open }: Props) {
  const { t } = useI18n()
  const where = useMemo(() => places(sessions, live.trees), [sessions, live.trees])
  const rows = useMemo(() => sessions.map((s) => ({ s, own: branches(s) })), [sessions])
  // The map is measured again only when something on it comes, goes or changes its place.
  const shape = JSON.stringify([
    where.map((p) => [p.port, p.sessions, p.lent]),
    rows.map(({ s, own }) => [
      s.id,
      s.state,
      !!s.files.length,
      !!servers(s).length,
      own.map((b) => [b.task.id, !!b.task.ended, b.kids.map((k) => [k.task.id, !!k.task.ended])]),
    ]),
    live.programs.map((p) => p.pid),
  ])
  const ports = usePorts(board, chosenPort(sel, where), shape),
    { port } = ports

  const flows = useMemo(() => {
    const map = new Map<string, Flow>()
    for (const { s, own } of rows) {
      if (s.state !== 'working' || s.ended) continue
      // Light runs to the agent while it reads, and to the folder while it changes something.
      const out = s.doing?.act === 'edit' || s.doing?.act === 'run'
      for (const p of where)
        if (p.sessions.includes(s.id)) map.set(p.port + '-' + s.id, out ? 'back' : 'on')
      for (const { task, kids } of own) {
        const to = taskPort(s.id, task.id)
        if (task.ended) continue
        if (asks.includes(task.kind)) map.set(s.id + '-' + to, 'on')
        if (task.kind === 'command' || task.kind === 'monitor') map.set(s.id + '-' + to, 'back')
        for (const k of kids) if (!k.task.ended) map.set(to + '-' + taskPort(s.id, k.task.id), 'on')
      }
    }
    return map
  }, [rows, where])
  const flow = (l: Link) => flows.get(l.source + '-' + l.target)

  return (
    <Canvas board={board} ports={ports} label={t('running.region')} name="rnBoard">
      <Lights board={board} flow={flow} />
      <Places
        agent={agent}
        root={root}
        live={live}
        sessions={sessions}
        places={where}
        port={port}
        open={open}
      />
      <div className="rnRows">
        {rows.map(({ s, own }) => (
          <div className="rnRow" key={s.id} data-ended={!!s.ended} data-move={s.id} data-loose>
            <SessionCard {...{ s, root, usual, port, open }} trees={live.trees} />
            <div className="rnBranches">
              {own.map(({ task, kids }) => (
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
                    trees={live.trees}
                    port={port}
                    open={open}
                  />
                  {kids.length > 0 && (
                    <div className="rnKids">
                      {kids.map((k) => (
                        <TaskNode
                          key={k.task.id}
                          session={s.id}
                          task={k.task}
                          depth={k.depth}
                          trees={live.trees}
                          port={port}
                          open={open}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {s.files.length > 0 && <FilesNode s={s} port={port} open={open} />}
              {servers(s).length > 0 && <ServersNode s={s} port={port} open={open} />}
            </div>
          </div>
        ))}
        {live.programs.length > 0 && <Outside live={live} port={port} open={open} />}
      </div>
    </Canvas>
  )
}
