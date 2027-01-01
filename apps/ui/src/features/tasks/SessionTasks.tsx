import { Link2, ListChecks } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { Linked } from './Linked'
import { useTaskLocation } from './location'
import { columnOf, reference, sameSession, type Run, type Task } from './model'
import { useFiles } from './store'
import { byStage, TaskPalette } from './TaskPalette'
import { TaskRow } from './TaskRow'
import { TaskSetup } from './TaskSetup'

/** A button with the tasks that a session is linked to. Each one opens from the list. */
export function SessionTasks({ ctx, id, run }: { ctx: Ctx; id: string; run: Run }) {
  const { t, fmt } = useI18n()
  const tasks = useFiles(id, 'tasks')
  const off = useTaskLocation(id)?.mode === 'off'
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState<'list' | 'link' | 'setup'>()
  const close = () => show(undefined)
  const isLinked = useCallback(
    (task: Task) => task.runs.some((r) => sameSession(r, run)),
    [run.client, run.id, run.key],
  )
  const offer = useCallback((task: Task) => !isLinked(task), [isLinked])
  const column = (task: Task) => columnOf(tasks.columns, task.state)
  const linked = tasks.items.filter(isLinked).sort((a, b) => byStage(column(a), column(b)))
  const label = t('tasks.linkedTasks')
  const count = linked.length ? `${label} (${fmt.number(linked.length)})` : label
  return (
    <>
      <button
        ref={button}
        className="iconBtn"
        data-off={off || undefined}
        aria-label={count}
        aria-haspopup="dialog"
        aria-expanded={!!open}
        data-tip={off ? t('tasks.tasksIsOff') : count}
        data-tip-detail={off ? t('tasks.setUpHint') : undefined}
        onClick={() => show(open ? undefined : off ? 'setup' : 'list')}
      >
        <ListChecks />
        {linked.length > 0 && <em>{fmt.number(linked.length)}</em>}
      </button>
      {open === 'setup' && <TaskSetup id={id} close={close} done={() => show('list')} />}
      {open === 'list' && (
        <Popover at={button} close={close} label={label} align="right" name="ftSessionTasks">
          <h3>{label}</h3>
          {linked.map((task) => (
            <Linked
              key={task.name}
              label={t('tasks.removeLink')}
              unlink={() =>
                tasks.put({ ...task, runs: task.runs.filter((r) => !sameSession(r, run)) }, true)
              }
            >
              <TaskRow
                w={{ tasks }}
                task={task}
                open={() => {
                  close()
                  ctx.openTasks(id, 'details/' + task.name)
                }}
              />
            </Linked>
          ))}
          {!linked.length && (
            <p>{t(tasks.error || (tasks.loaded ? 'tasks.noLinkedTask' : 'common.reading'))}</p>
          )}
          <button className="btn ghost small" disabled={!tasks.loaded} onClick={() => show('link')}>
            <Link2 /> {t('tasks.linkToTask')}
          </button>
        </Popover>
      )}
      {open === 'link' && (
        <TaskPalette
          w={{ tasks }}
          at={button}
          title={t('tasks.linkToTask')}
          offer={offer}
          activeFirst
          choose={(task) => {
            tasks.put({ ...task, runs: [reference(run), ...task.runs] }, true)
            show('list')
          }}
          create={() => {
            close()
            ctx.openTasks(id, '')
          }}
          close={close}
        />
      )}
    </>
  )
}
