import { ChevronRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { columnOf, taskId, type Task } from './model'
import type { Work } from './work'

/** One task in a list of linked ones: its status, number and title. */
export function TaskRow({ w, task, open }: { w: Pick<Work, 'tasks'>; task: Task; open: () => void }) {
  const { t } = useI18n()
  const column = columnOf(w.tasks.columns, task.state)
  const Icon = statusIcon(column)
  return (
    <button className="ftChild" onClick={open} data-stage={column.stage}>
      <Icon aria-label={statusName(column, t)} data-tip={statusName(column, t)} />
      <small>#{taskId(task.name)}</small>
      <span className="cut">{task.title}</span>
      <ChevronRight />
    </button>
  )
}
