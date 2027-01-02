import { HandoffButton } from '../tasks/HandoffButton'
import { previous } from '../tasks/runs'
import { TasksButton } from '../tasks/TasksButton'
import type { StoredSession } from '@fledgent/contracts'
import { RotateCw } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Conversation } from './Conversation'
import { Ended } from './Ended'
import { RunMenu, useRunOptions } from './RunFields'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { Locked } from './Locked'
import { MadeButton } from './MadeButton'
import { StoredMark } from './Mark'
import { MemberMark } from './MemberMark'
import { keyOf } from './model'
import { PaneTitle } from './Picker'
import { capital } from './Step'
import type { Made } from './useMade'

/** An earlier session: its conversation to read, and the way to go on with it. */
export function StoredPane({
  ctx,
  s,
  agent,
  made,
}: {
  ctx: Ctx
  s: StoredSession
  agent?: string
  made?: Made
}) {
  const { t, fmt } = useI18n()
  const { client, key, dir } = s
  const { moving, bring } = ctx.outside
  const source = { client, key },
    find = useFind(source)
  // On the page of a project its name is around this.
  const view = ctx.db.agents.find((a) => a.id === s.agent)
  const project = agent ? undefined : view?.name
  const busy = moving.has(keyOf(s)),
    title = s.title ?? s.prompt ?? t('running.untitled'),
    button = t(busy ? 'terminals.starting' : 'terminals.resume')
  const run = useRunOptions(view, client, key)
  const resume = () => void bring({ client, key, title, dir }, { options: run.options })
  return (
    <section className="tmPane tmOutPane" data-mood={s.runs ? 'open' : 'ended'} aria-label={title}>
      <header>
        <PaneTitle
          mark={<StoredMark client={client} runs={!!s.runs}>{s.member ? <MemberMark session={s} icon={view?.icon} /> : undefined}</StoredMark>}
          title={title}
          about={[project, s.memberName, names[client], s.branch].filter(Boolean).join(' · ')}
          hint={dir ?? undefined}
          session={{ id: key, copy: ctx.copy }}
        />
        <span className="tmDoing">
          <span className="cut">{s.runs ? t('terminals.mood_open') : fmt.time(s.used)}</span>
        </span>
        <span className="tmTools">
          {view && <RunMenu run={run} />}
          {view && <TasksButton openTask={made?.openTask} ctx={ctx} id={view.id} run={previous(s)} />}
          <HandoffButton id={s.agent ?? agent} run={previous(s)} />
          <FindButton find={find} />
          <MadeButton made={made} />
        </span>
      </header>
      <Conversation key={s.id} from={source} ended={!s.runs} find={find} />
      {s.runs ? (
        <Locked client={client} hint={t('terminals.locked', { button })}>
          <p>{capital(t('terminals.outsideCopy', { app: t('terminals.anotherWindow') }))}</p>
          <button className="btn primary" disabled={busy || run.invalid} onClick={resume}>
            <RotateCw />
            {button}
          </button>
        </Locked>
      ) : (
        <Ended message={t('terminals.body_ended')} busy={busy || run.invalid} resume={resume} />
      )}
    </section>
  )
}
