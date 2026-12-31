import { ChevronRight, ListChecks, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Translator } from '@fledgent/i18n'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { ClientIcon, owner } from './Editor'
import { PriorityIcon, tagTint } from './Labels'
import { columnOf, taskId, type Task } from './model'
import { resolve, status, type Work } from './work'

// Keep a busy session or a large backlog from pushing the selected task off screen.
export function Branch({
  icon: Icon,
  label,
  count,
  first = 3,
  row,
}: {
  icon: LucideIcon
  label: string
  count: number
  /** So many rows are there at once. */
  first?: number
  row: (index: number) => ReactNode
}) {
  const { t } = useI18n()
  const [expanded, expand] = useState(false)
  return (
    <>
      <div className="nodeHead">
        <Icon />
        <strong>{label}</strong>
        <em>{count}</em>
      </div>
      {Array.from({ length: expanded ? count : Math.min(first, count) }, (_, i) => row(i))}
      {count > first && (
        <button className="nodeRow ftMapMore" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? t('terminals.less') : t('common.showMore')}
        </button>
      )}
    </>
  )
}

const owners = (task: Task, t: Translator) => task.owners.map((id) => owner(id, t)).join(', ')

/** A task that shares its card with others. In one of a single status it says whose it is instead. */
export function TaskRow({
  w,
  task,
  open,
  owned = false,
}: {
  w: Work
  task: Task
  open: () => void
  owned?: boolean
}) {
  const { t } = useI18n()
  const column = columnOf(w.tasks.columns, task.state),
    Icon = statusIcon(column)
  return (
    <button className="nodeRow ftMapTask" data-stage={column.stage} onClick={open}>
      <Icon />
      <span>
        <b title={task.title}>{task.title}</b>
        <small>
          #{taskId(task.name)} ·{' '}
          {owned ? owners(task, t) || t('tasks.unassigned') : statusName(column, t)}
        </small>
      </span>
      <TaskMood w={w} task={task} />
      <ChevronRight />
    </button>
  )
}

/** Says when a session is at work on this task, or waits for an answer. */
function TaskMood({ w, task }: { w: Work; task: Task }) {
  const { t } = useI18n()
  const moods = task.runs.map((r) => status(resolve(w.sources, r)))
  const mood = ['waiting', 'working'].find((x) => moods.some((y) => x === y))
  if (!mood) return null
  return (
    <em className="ftMapMood" data-mood={mood}>
      {t(mood === 'waiting' ? 'tasks.needsYou' : 'terminals.mood_working')}
    </em>
  )
}

/** What the card of a single task says. `brief` leaves out what a map with many of them has no room for. */
export function TaskFace({
  w,
  task,
  open,
  expanded,
  brief = false,
}: {
  w: Work
  task: Task
  open: () => void
  expanded?: boolean
  brief?: boolean
}) {
  const { t } = useI18n()
  const column = columnOf(w.tasks.columns, task.state)
  const Icon = statusIcon(column)
  const assignees = owners(task, t)
  const completed = task.checks.filter((x) => x.ok).length
  return (
    <button className="ftMapTitle" aria-expanded={expanded} onClick={open}>
      <span className="ftBetween">
        <span className="ftMapStatus" data-stage={column.stage}>
          <Icon />
          <span className="cut">{statusName(column, t)}</span>
        </span>
        <small>
          {brief && <TaskMood w={w} task={task} />}#{taskId(task.name)}{' '}
          <PriorityIcon value={task.priority} />
        </small>
      </span>
      <b title={task.title}>{task.title}</b>
      {!brief && task.tags.length > 0 && (
        <span className="ftTags">
          {task.tags.slice(0, 3).map((tag) => (
            <span className="ftTag" key={tag} {...tagTint(w, tag)}>
              {tag}
            </span>
          ))}
          {task.tags.length > 3 && <small>+{task.tags.length - 3}</small>}
        </span>
      )}
      {(!brief || task.owners.length > 0 || task.checks.length > 0) && (
        <span className="ftBetween ftMapMeta">
          <span className="ftAssigned" title={assignees}>
            <ClientIcon w={w} id={task.owners[0] ?? 'Unassigned'} />
            <span className="cut">{assignees || t('tasks.unassigned')}</span>
          </span>
          {task.checks.length > 0 && (
            <span>
              <ListChecks /> {completed}/{task.checks.length}
              <progress aria-label={t('tasks.checklist')} value={completed} max={task.checks.length} />
            </span>
          )}
        </span>
      )}
    </button>
  )
}
