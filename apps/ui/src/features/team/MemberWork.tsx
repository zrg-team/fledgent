import type { TeamMember } from '@fledgent/contracts'
import { translateText, type Text } from '@fledgent/i18n'
import { ChevronRight } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { statusIcon, statusName } from '../tasks/Columns'
import { columnOf } from '../tasks/model'
import { Ago } from '../terminals/SessionRow'
import { Some } from './Part'
import { AllSessions, SessionSign } from './SessionSign'
import {
  askLater,
  fewOf,
  goesOn,
  stateOf,
  type MemberSession,
  type OpenSession,
  type Sessions,
} from './sessions'
import type { Tasks } from './Team'

const none: Sessions[string] = { total: 0, list: [] }
export type Unread = { problem: Text; again: () => void } | ''

/** The first sessions of a member, the way to all of them, and its open tasks. Each line leads there. */
export function MemberWork({
  ctx,
  m,
  tasks,
  sessions: { total, list } = none,
  unread,
  open,
}: {
  ctx: Ctx
  m: TeamMember
  tasks: Tasks
  sessions?: Sessions[string]
  unread?: Unread
  open: OpenSession
}) {
  const { t } = useI18n()
  // A line for only one more would be as long as that one.
  const few = fewOf(list, total === 6 ? 6 : 5)
  const mine = tasks.open.filter((task) =>
    task.owners.some((owner) => owner.toLowerCase() === m.name.toLowerCase()),
  )
  return (
    <>
      {(total > 0 || unread) && (
        <section className="memberWork" aria-label={t('terminals.sessions')}>
          <h4>{t('terminals.sessions')}</h4>
          {few.map((s) => (
            <SessionLine key={s.id} s={s} open={() => open(m.id, s)} />
          ))}
          {total > few.length && (
            <button
              type="button"
              className="memberLine session rest"
              onClick={() => open(m.id, list[0]!, true)}
            >
              <AllSessions total={total} asks={askLater(list, few)} />
              <ChevronRight />
            </button>
          )}
          {unread && (
            <p className="need" role="alert">
              {translateText(unread.problem, t)}{' '}
              <button type="button" className="link" onClick={unread.again}>
                {t('team.retry')}
              </button>
            </p>
          )}
        </section>
      )}
      {mine.length > 0 && (
        <section className="memberWork" aria-label={t('app.page_tasks')}>
          <h4>{t('app.page_tasks')}</h4>
          <Some first={3}>
            {mine.map((task) => {
              const column = columnOf(tasks.columns, task.state),
                Icon = statusIcon(column)
              return (
                <button
                  type="button"
                  className="memberLine"
                  data-stage={column.stage}
                  key={task.name}
                  onClick={() => ctx.openTasks(ctx.a.id, 'details/' + task.name)}
                >
                  <Icon aria-label={statusName(column, t)} />
                  <span className="cut">{task.title}</span>
                  <ChevronRight />
                </button>
              )
            })}
          </Some>
        </section>
      )}
    </>
  )
}

/** What it is about, and at the end how it is doing and since when. */
function SessionLine({ s, open }: { s: MemberSession; open: () => void }) {
  const { t } = useI18n()
  const title = s.title ?? t('running.untitled'),
    mood = t(`terminals.mood_${s.mood}`)
  const says = ['waiting', 'failed', 'stopped'].includes(s.mood)
  const asked = s.asked !== title && s.asked
  return (
    <button
      type="button"
      className="memberLine session"
      data-s={stateOf(s)}
      title={[title, names[s.client], asked].filter(Boolean).join(' · ')}
      onClick={open}
    >
      <span className="cut">{title}</span>
      <small>
        {goesOn(s) && <SessionSign s={s} label={says ? undefined : mood} />}
        {says && mood + ' · '}
        <Ago since={s.at} />
      </small>
    </button>
  )
}
