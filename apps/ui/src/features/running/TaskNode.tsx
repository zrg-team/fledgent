import { Check, CircleX, GitBranch, Square } from 'lucide-react'
import type { LiveTree } from '@fledgent/contracts'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { sign } from '../../lib/sign'
import { Elapsed } from './Elapsed'
import { iconOf } from './icons'
import { endLabel, type Task } from './model'
import { taskPort, type Open } from './nodes'
import { Phases } from './Phases'
import { ScheduleView } from './ScheduleView'
import { SiteLink } from './SiteLink'
import { NowLine } from './StepLine'
import { canStop, StopTask } from './StopTask'

type Props = {
  session: string
  task: Task
  /** The ports of what it started itself. */
  kids?: string
  /** For what another task has started, which can be moved by itself. */
  depth?: number
  trees: LiveTree[]
  port: Port
  open: Open
}

/** Something a session runs: a sub-agent, a workflow, a website, a command, a timer. */
export const TaskNode = memo(function TaskNode({
  session,
  task,
  kids = '',
  depth,
  trees,
  port,
  open,
}: Props) {
  const { t, fmt } = useI18n()
  const Icon = !task.ended
    ? iconOf(task)
    : task.failed
      ? CircleX
      : task.failed === false
        ? Check
        : Square
  const tree = task.tree && trees.find((x) => x.id === task.tree)
  const title = task.title || t(`running.one_${task.kind}`)
  return (
    <div
      className="node rnTask"
      data-kind={task.kind}
      data-site={(!task.ended && !!task.port) || undefined}
      data-ended={!!task.ended}
      data-failed={task.failed}
      style={depth ? { marginLeft: depth * 16 } : undefined}
      {...port(taskPort(session, task.id), kids)}
      data-move={depth === undefined ? undefined : taskPort(session, task.id)}
    >
      <button
        className="rnOpen"
        aria-label={title}
        onClick={() => open({ pane: 'task', session, id: task.id })}
      />
      <i className="tile">
        <Icon />
      </i>
      <span className="rnWhat">
        <span className="rnName">
          <b className="cut" title={task.title}>
            {title}
          </b>
          {tree && (
            <small className="rnTree" title={tree.path}>
              <GitBranch />
              <span className="cut">{tree.branch ?? tree.id}</span>
            </small>
          )}
        </span>
        {task.kind === 'workflow' && !task.ended && <Phases list={task.phases} />}
        {task.kind === 'timer' && !task.ended ? (
          <ScheduleView task={task} />
        ) : (
          <span className="rnSub">
            <Line task={task} />
            {task.load && !task.ended && <small className="rnLoad">{fmt.bytes(task.load.memory)}</small>}
            {task.ended ? (
              <time>{elapsed(t, task.ended - task.since)}</time>
            ) : (
              <Elapsed since={task.since} />
            )}
          </span>
        )}
      </span>
      {!task.ended && task.kind !== 'timer' && (
        <span className="rnActs">
          {task.port && <SiteLink port={task.port} />}
          {canStop(task) && <StopTask session={session} task={task} />}
        </span>
      )}
    </div>
  )
})

function Line({ task }: { task: Task }) {
  const { t } = useI18n()
  if (task.ended) return <small>{t(endLabel(task))}</small>
  if (task.kind === 'agent') return <NowLine doing={task.doing} steps={task.steps} />
  if (task.kind === 'question') return <small>{t('running.answering')}</small>
  if (task.kind === 'workflow')
    return <small>{task.of > 0 && t('running.agentsDone', { done: task.done, of: task.of })}</small>
  if (task.kind === 'program') return <small className="cut">{t('running.leftRunning')}</small>
  // The newest line of output, the way a terminal shows it.
  const text = task.line ?? task.detail
  return text ? (
    <code className="rnTty" data-live={!!task.line} ref={sign}>
      <span className="cut" key={text}>
        {text}
      </span>
    </code>
  ) : (
    <small>{t('running.noOutput')}</small>
  )
}
