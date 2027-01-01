import {
  CheckCheck,
  ChevronRight,
  Circle,
  CircleDashed,
  CirclePause,
  ListChecks,
  Plus,
  UsersRound,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { folderProblem, useTaskLocation } from '../tasks/location'
import { owner } from '../tasks/model'
import { useFiles } from '../tasks/store'
import { useTeam } from '../team/store'
import { inLine } from './model'
import { progressOf } from './progress'
import { SummarySection } from './SummarySection'

export function TaskSummary({ ctx }: { ctx: Ctx }) {
  const { a, go } = ctx
  const { t, fmt } = useI18n()
  const [failed, fail] = useState(false)
  const location = useTaskLocation(a.id, fail)
  const tasks = useFiles(a.id, 'tasks')
  const team = useTeam(a.id)
  const { members } = team
  const progress = useMemo(() => progressOf(tasks.items, tasks.columns), [tasks.items, tasks.columns])
  const { done, total, working, todo, blocked, first } = progress
  const off = location?.mode === 'off'
  const warning = tasks.error || (failed && !location ? 'tasks.readError' : '')
  const status = off
    ? t('tasks.tasksIsOff')
    : warning
      ? folderProblem(warning, t)
      : !tasks.loaded
        ? t('tasks.readingTasks')
        : ''
  const board = () => go(off || !location ? 'settings' : 'tasks')
  return (
    <SummarySection
      icon={ListChecks}
      title={t('app.page_tasks')}
      open={board}
      count={!status && total ? t('overview.completed', { done, total }) : undefined}
    >
      {status ? (
        <button className="summaryEmpty" onClick={board}>
          {status}
        </button>
      ) : total ? (
        <>
          <button className="summaryProgress" onClick={board}>
            <span aria-hidden="true">
              <i style={{ flex: done }} />
              <i style={{ flex: working }} />
              <i style={{ flex: todo }} />
            </span>
            <small>
              <span>
                {fmt.number(done)} {t('tasks.Done')}
              </span>
              <span>
                {fmt.number(working)} {t('tasks.progress')}
              </span>
              <span>
                {fmt.number(todo)} {t('tasks.todo')}
              </span>
              {!!blocked && (
                <span>
                  {fmt.number(blocked)} {t('tasks.blocked')}
                </span>
              )}
            </small>
          </button>
          {!first.length && (
            <p className="summaryEmpty">
              <CheckCheck />
              {t('overview.allDone')}
            </p>
          )}
          {first.map(({ task, active, blocked }) => {
            const Icon = blocked ? CirclePause : active ? CircleDashed : Circle
            const state = t(blocked ? 'tasks.blocked' : active ? 'tasks.progress' : 'tasks.todo')
            const title = task.title || task.name
            return (
              <button
                className="summaryRow"
                key={task.name}
                title={title}
                data-state={blocked ? 'waiting' : active ? 'working' : undefined}
                onClick={() => ctx.openTasks(a.id, 'details/' + task.name)}
              >
                <Icon />
                <span>
                  <b className="cut">{title}</b>
                  <small className="cut">
                    {state} ·{' '}
                    {inLine(
                      task.owners.map((id) => owner(id, t)),
                      2,
                    ) || t('tasks.unassigned')}
                  </small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </>
      ) : (
        <div className="summaryEmpty">
          <p>{t('overview.noTasks')}</p>
          <button className="btn small" onClick={() => go('tasks', 'new')}>
            <Plus />
            {t('tasks.newTask')}
          </button>
        </div>
      )}
      {!!tasks.invalid.length && (
        <button className="summaryInvalid" onClick={board}>
          {t('overview.invalidTasks', { count: tasks.invalid.length })}
        </button>
      )}
      <button className="summaryTeam" onClick={() => go('team')}>
        <UsersRound />
        {t('app.page_team')}
        <small className="cut">
          {team.error
            ? t('overview.unavailable')
            : !team.loaded
              ? t('common.reading')
              : members.length
                ? inLine(members.map((m) => m.name))
                : t('team.noTeam')}
        </small>
        <ChevronRight />
      </button>
    </SummarySection>
  )
}
