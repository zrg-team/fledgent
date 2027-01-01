import { useState, type ComponentProps } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { preview } from '../../services/api'
import { SessionResults } from '../preview/SessionResults'
import { useResults } from '../preview/useResults'
import { stepSession, taskId, type Run, type Task } from './model'
import { sessionRuns } from './StepSessions'
import { resolve, status, type Work } from './work'

/** Only the selected conversation needs to read its log. Resumes share one set of results. */
export function TaskResults({
  w,
  task,
  run,
  choose,
  close,
}: {
  w: Work
  task: Task
  run: Run
  choose: (id: string) => void
  close: () => void
}) {
  const { t } = useI18n()
  const runs = sessionRuns(task)
  return (
    <>
      <div className="ftResultSession">
        <strong className="cut" title={task.title}>
          #{taskId(task.name)} · {task.title}
        </strong>
        <select
          className="ftSelect"
          aria-label={t('tasks.reviewSession')}
          value={stepSession(run)}
          onChange={(e) => choose(runs.get(e.target.value)!.id)}
        >
          {[...runs].map(([id, r], i) => (
            <option key={id} value={id}>
              {i + 1}/{runs.size} · {names[r.client]} · {resolve(w.sources, r)?.title || r.title}
            </option>
          ))}
        </select>
      </div>
      <Conversation key={stepSession(run)} w={w} run={run} close={close} />
    </>
  )
}

function Conversation({ w, run, close }: { w: Work; run: Run; close: () => void }) {
  const { locale } = useI18n()
  const source = resolve(w.sources, run)
  const key = source?.key || run.key
  const session = key ? { client: run.client, key } : undefined
  const now = useResults(session && w.id, status(source) === 'working', { session })
  const [picked, pick] = useState<ComponentProps<typeof SessionResults>['picked']>()
  return (
    <SessionResults
      embedded
      ctx={w.ctx}
      terminal={source?.terminal}
      session={session}
      now={now}
      picked={picked}
      pick={pick}
      external={({ path, generated }) => {
        void preview.show(w.id, path, 'program', locale, generated).catch(w.ctx.fail)
      }}
      close={close}
    />
  )
}
