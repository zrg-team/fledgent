import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  CornerLeftUp,
  Link2Off,
  ListPlus,
  ListTree,
  Plus,
  X,
} from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { StatusPicker, statusIcon, statusName } from './Columns'
import type { Change } from './Editor'
import { LinkTaskButton } from './LinkTask'
import { blank, childTasks, columnOf, completed, taskId, unplaced, type Task } from './model'
import { nextTaskName } from './store'
import type { Work } from './work'

type Props = { w: Work; task: Task; pick: (name: string) => void }

export function ParentTask({ w, task, pick, change }: Props & { change: Change }) {
  const { t } = useI18n()
  const name = task.parent
  if (!name) return null
  const parent = w.tasks.get(name)
  return (
    <div className="ftParent">
      <button className="ftText" disabled={!parent} onClick={() => pick(name)}>
        <CornerLeftUp />
        {t('tasks.parentTask')} #{taskId(name)}
        <span className="cut">{parent?.title ?? t('tasks.fileUnavailable')}</span>
      </button>
      <button
        className="iconBtn small"
        aria-label={t('tasks.unlinkParent')}
        data-tip={t('tasks.unlinkParent')}
        onClick={() => change({ parent: undefined })}
      >
        <Link2Off />
      </button>
    </div>
  )
}

function ChildEntry({ w, task, close }: Pick<Props, 'w' | 'task'> & { close: () => void }) {
  const { t } = useI18n()
  const [title, type] = useState('')
  const [state, select] = useState(unplaced.id)
  const field = useRef<HTMLInputElement>(null)
  const column = columnOf(w.tasks.columns, state)
  useEffect(() => {
    field.current?.focus()
    field.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  function save() {
    if (!title.trim() || !w.tasks.get(task.name)) return
    const child = blank(nextTaskName(w.tasks), column.id)
    w.tasks.put({ ...child, title: title.trim(), parent: task.name }, true)
    type('')
    field.current?.focus()
  }
  return (
    <div className="ftChildEntry ftProps">
      <StatusPicker w={w} state={column.id} select={select} />
      <input
        className="ftAdd"
        ref={field}
        value={title}
        maxLength={150}
        aria-label={t('tasks.childTaskTitle')}
        placeholder={t('tasks.childTaskTitle')}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
          e.preventDefault()
          e.stopPropagation()
          if (e.key === 'Escape') close()
          else save()
        }}
      />
      <button
        className="iconBtn small ftSaveChild"
        disabled={!title.trim()}
        aria-label={t('tasks.createChildTask')}
        data-tip={t('tasks.createChildTask')}
        onClick={save}
      >
        <Check />
      </button>
      <button
        className="iconBtn small"
        aria-label={t('tasks.cancel')}
        data-tip={t('tasks.cancel')}
        onClick={close}
      >
        <X />
      </button>
    </div>
  )
}

export function ChildTasks({
  w,
  task,
  pick,
  adding,
  show,
}: Props & { adding: boolean; show: (adding: boolean) => void }) {
  const { t } = useI18n()
  const children = childTasks(w.tasks.items, task.name)
  const done = children.filter((child) => completed(child, w.tasks.columns)).length
  const open = useRef<HTMLButtonElement>(null)
  function close() {
    show(false)
    requestAnimationFrame(() => open.current?.focus({ preventScroll: true }))
  }
  return (
    <section className="ftSection ftChildren">
      <div className="ftBetween">
        {(!!children.length || adding) && (
          <h3>
            <ListTree /> {t('tasks.childTasks')}{' '}
            <small>
              {done} / {children.length}
            </small>
          </h3>
        )}
        <div className="ftActions">
          <button className="ftText" ref={open} hidden={adding} onClick={() => show(true)}>
            {children.length ? <Plus /> : <ListPlus />} {t('tasks.addChildTask')}
          </button>
          <LinkTaskButton w={w} t={task} startWithChild />
        </div>
      </div>
      {adding && <ChildEntry w={w} task={task} close={close} />}
      {children.map((child) => {
        const column = columnOf(w.tasks.columns, child.state)
        const Icon = statusIcon(column)
        return (
          <button
            className="ftChild"
            key={child.name}
            onClick={() => pick(child.name)}
            data-stage={column.stage}
          >
            <Icon aria-label={statusName(column, t)} data-tip={statusName(column, t)} />
            <small>#{taskId(child.name)}</small>
            <span className="cut">{child.title}</span>
            <ChevronRight />
          </button>
        )
      })}
    </section>
  )
}
