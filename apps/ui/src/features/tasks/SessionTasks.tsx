import { Link2, ListChecks } from 'lucide-react'
import { Fragment, useCallback, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { plainLine } from '../../components/writing/markdown'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { changeStatus } from './changeStatus'
import { StatusSelect } from './Columns'
import { FileProblem } from './FileProblem'
import { Linked } from './Linked'
import { useTaskLocation } from './location'
import { columnOf, reference, sameSession, type Run, type Task } from './model'
import { useFiles } from './store'
import { byStage, TaskPalette } from './TaskPalette'
import { sessionSteps } from './taskSessions'
import { TaskRow } from './TaskRow'
import { TaskSetup } from './TaskSetup'

/** A button with the tasks that a session is linked to. Each one opens from the list. */
export function SessionTasks({
  ctx,
  id,
  run,
  openTask,
}: {
  ctx: Ctx
  id: string
  run: Run
  openTask?: (name: string, run: Run) => void
}) {
  const { t, fmt } = useI18n()
  const tasks = useFiles(id, 'tasks')
  const off = useTaskLocation(id)?.mode === 'off'
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState<'list' | 'link' | 'setup'>()
  const [problem, report] = useState('')
  const close = () => {
    report('')
    show(undefined)
  }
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
          <FileProblem files={tasks} />
          {problem && (
            <p className="ftProblem" role="alert">
              {problem}
            </p>
          )}
          {linked.map((task) => {
            const steps = sessionSteps(task, run)
            return (
              <Fragment key={task.name}>
                <Linked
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
                      if (openTask) openTask(task.name, run)
                      else ctx.openTasks(id, 'details/' + task.name)
                    }}
                  />
                  <StatusSelect
                    columns={tasks.columns}
                    task={task}
                    value={task.state}
                    disabled={!!tasks.error}
                    select={(state) => {
                      report('')
                      void changeStatus(tasks, task, state, t, report, (latest) =>
                        tasks.put({ ...latest, state }, true),
                      )
                    }}
                  />
                </Linked>
                {!!steps.length && (
                  <div
                    className="ftSessionSteps"
                    role="group"
                    aria-label={task.title + ' · ' + t('tasks.checklist')}
                  >
                    {steps.map(({ step, index }) => (
                      <label key={index}>
                        <input
                          type="checkbox"
                          checked={step.ok}
                          disabled={!!tasks.error}
                          onChange={() =>
                            tasks.put(
                              {
                                ...task,
                                checks: task.checks.map((x, i) =>
                                  i === index ? { ...x, ok: !x.ok } : x,
                                ),
                              },
                              true,
                            )
                          }
                        />
                        <span>
                          {plainLine(step.text) || t('tasks.checklistStep') + ' ' + (index + 1)}
                        </span>
                        {step.session && (
                          <Link2 aria-label={t('tasks.linkedSteps')} data-tip={t('tasks.linkedSteps')} />
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </Fragment>
            )
          })}
          {!linked.length && !tasks.error && (
            <p>{t(tasks.loaded ? 'tasks.noLinkedTask' : 'common.reading')}</p>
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
