import type { LiveLoad } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { useActs } from './acts'
import type { Task } from './model'
import { StopButton } from './StopButton'

/** A sub-agent, a workflow and a timer live inside the client, so only their session can end them. */
export const canStop = (task: Task) =>
  !task.ended && ['command', 'monitor', 'program', 'server'].includes(task.kind)

export function StopTask({
  session,
  task,
  sum,
  words,
}: {
  session: string
  task: Task
  sum?: LiveLoad
  words?: boolean
}) {
  const { t } = useI18n()
  const { endTask } = useActs()
  return (
    <StopButton
      end={() => endTask(session, task)}
      name={task.title || t(`running.one_${task.kind}`)}
      sum={sum ?? task.load ?? undefined}
      stays={t(
        task.kind === 'server'
          ? 'running.stopServer'
          : task.kind === 'program'
            ? 'running.stopProgram'
            : 'running.stopCommand',
      )}
      words={words}
    />
  )
}
