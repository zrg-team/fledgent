import { ArrowUpRight, Link2Off } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { close, type Dialog } from './dialog'
import { FileProblem } from './FileProblem'
import { ref, taskId, type Task } from './model'
import { openSource, resolve, working, type Work } from './work'

/** The board, task launch and column editor all explain the same prerequisites. */
export function Blockers({ w, choice }: { w: Work; choice: Dialog }) {
  const { t } = useI18n()
  const { tasks, ctx, id } = w
  const [busy, wait] = useState(false)
  const cards = tasks.items.filter((x) =>
    choice.column ? x.state === choice.column : x.name === choice.task,
  )
  const rows = cards
    .map((task) => {
      const runs = choice.includeSessions
        ? working(w, task).flatMap((run) => resolve(w.sources, run) ?? [])
        : []
      return {
        task,
        needs: tasks.blocked(task),
        sessions: [...new Map(runs.map((s) => [ref(s), s])).values()],
      }
    })
    .filter((x) => x.needs.length || x.sessions.length)
  const open = (task: Task) => {
    close()
    ctx.openTasks(id, 'details/' + task.name)
  }
  async function remove(task: Task, name: string) {
    wait(true)
    try {
      await tasks.flush()
      await tasks.load()
      const latest = tasks.get(task.name)
      if (
        !latest?.needs.includes(name) ||
        tasks.get(name) ||
        tasks.invalid.includes(name) ||
        tasks.error
      )
        return
      tasks.put({ ...latest, needs: latest.needs.filter((x) => x !== name) }, true)
      await tasks.flush()
    } finally {
      wait(false)
    }
  }
  return (
    <Modal name="ftModal ftBlockers" title={t('tasks.reviewBlockers')} close={close} busy={busy} instead>
      <FileProblem files={tasks} />
      {rows.map(({ task, needs, sessions }) => (
        <section key={task.name}>
          <button className="ftText" onClick={() => open(task)} disabled={busy}>
            #{taskId(task.name)} · {task.title} <ArrowUpRight />
          </button>
          {!!needs.length && <small>{t('tasks.prerequisites')}</small>}
          {needs.map((name) => {
            const other = tasks.get(name)
            return (
              <div className="ftBetween" key={name}>
                <span>
                  {other
                    ? '#' + taskId(name) + ' · ' + other.title
                    : name + ' · ' + t('tasks.fileUnavailable')}
                </span>
                {other ? (
                  <button className="btn small" onClick={() => open(other)} disabled={busy}>
                    {t('tasks.openTask')}
                  </button>
                ) : (
                  !tasks.invalid.includes(name) && (
                    <button
                      className="btn small"
                      disabled={busy || !!tasks.error}
                      onClick={() => remove(task, name)}
                    >
                      <Link2Off />
                      {t('tasks.removeMissingLink')}
                    </button>
                  )
                )}
              </div>
            )
          })}
          {!!sessions.length && <small>{t('tasks.openSessions', { count: sessions.length })}</small>}
          {sessions.map((s) => (
            <div className="ftBetween" key={ref(s)}>
              <span>
                {names[s.client]} · {s.title}
              </span>
              <button className="btn small" disabled={busy} onClick={() => openSource(ctx, s)}>
                {t('tasks.openSession')}
              </button>
            </div>
          ))}
        </section>
      ))}
      {!rows.length && !tasks.error && (
        <p>{t(cards.length ? 'tasks.noBlockers' : 'tasks.statusChanged')}</p>
      )}
      <div className="ftActions">
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.close')}
        </button>
        {!rows.length && choice.retry && !!cards.length && (
          <button
            className="btn primary"
            disabled={busy || !!tasks.error}
            onClick={() => {
              close()
              choice.retry?.(cards[0])
            }}
          >
            {t('tasks.retry')}
          </button>
        )}
      </div>
    </Modal>
  )
}
