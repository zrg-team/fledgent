import { clients, type LiveContainer, type LiveWhy, type StoredSession } from '@fledgent/contracts'
import { ArrowLeft, Container } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { Ctx } from '../../../app/context'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { memory, running } from '../../../services/api'
import { Output } from '../../terminals/Output'
import { ContainerActs } from '../ContainerActs'
import { moodOf, nameOf, stateOf } from '../containers'
import { runs } from '../runs'
import { Elapsed } from '../Elapsed'
import type { Session } from '../model'
import type { Open } from '../nodes'
import { SiteLink } from '../SiteLink'
import { Figures, Part, UseHead } from './parts'

/** One container: why it is here, what it takes, and what it writes. */
export function ContainerPane({
  ctx,
  c,
  at,
  sessions,
  open,
}: {
  ctx: Ctx
  c: LiveContainer
  at: number
  sessions: Session[]
  open: Open
}) {
  const { t, fmt } = useI18n()
  const project = ctx.a.id
  const read = useCallback((from: number) => running.containerLog(project, c.id, from), [project, c.id])
  const name = nameOf(c)
  const on = runs(c)
  const site = on && c.ports.find((p) => p.page)
  return (
    <>
      <header className="rnHead">
        <button className="rnBack" onClick={() => open({ pane: 'containers' })}>
          <ArrowLeft />
          <span className="cut">{t('containers.title')}</span>
        </button>
        <div className="rnHeadTop">
          <span className="tile">
            <Container />
          </span>
          <div>
            <h2 title={c.name}>{name}</h2>
            <small className="rnContainer" data-mood={moodOf(c, at)}>
              <em>{stateOf(c, t)}</em>
              {' · '}
              <Elapsed since={c.since} />
            </small>
          </div>
        </div>
        <div className="detailsActs">
          {site && <SiteLink port={site.port} words />}
          <ContainerActs c={c} words />
        </div>
      </header>
      <Part name={t('containers.why')}>
        <Why ctx={ctx} why={c.why} sessions={sessions} open={open} />
      </Part>
      {c.load && (
        <Part
          name={t('running.computer')}
          value={t('running.loadShort', {
            cpu: fmt.percent(c.load.cpu / 100),
            memory: fmt.bytes(c.load.memory),
          })}
        >
          <div className="rnUse" role="table">
            <UseHead />
            <div role="row">
              <span role="cell">
                <span className="cut">{name}</span>
              </span>
              <Figures sum={c.load} />
            </div>
          </div>
        </Part>
      )}
      <Part name={t('running.writes')}>
        <div className="rnOutput">
          <Output key={c.id} about={c.id} read={read} label={name} ended={!on} />
        </div>
      </Part>
      <Facts
        rows={[
          [t('containers.name'), c.service && c.name],
          [t('containers.image'), c.image],
          [t('containers.stack'), c.stack],
          [
            t('containers.ports'),
            c.ports.length > 0 && c.ports.map((p) => `localhost:${p.port} → ${p.inside}`).join(', '),
          ],
          [t('containers.created'), fmt.time(c.created)],
          [t('containers.code'), !on && c.state !== 'created' && String(c.code ?? '')],
          [t('containers.engine'), c.engine],
        ]}
      />
    </>
  )
}

/** The reason why it is in the list. Nobody has to believe it without a proof. */
function Why({ ctx, why, sessions, open }: { ctx: Ctx; why: LiveWhy; sessions: Session[]; open: Open }) {
  const { t, fmt } = useI18n()
  if (why.kind !== 'session')
    return (
      <>
        <p>{t(`containers.why_${why.kind}`)}</p>
        <CopyLine text={why.path || ctx.a.root} copy={ctx.copy} />
      </>
    )
  const live = sessions.find((s) => s.client === why.client && s.key === why.key)
  return (
    <>
      <p>{t('containers.why_session', { time: fmt.moment(why.at) })}</p>
      <ul className="rowList">
        <li>
          <Starter ctx={ctx} why={why} show={live && (() => open({ pane: 'session', id: live.id }))} />
        </li>
      </ul>
    </>
  )
}
/** A session that has ended is only looked for when somebody wants to see it. */
function Starter({
  ctx,
  why: { client, key, title },
  show,
}: {
  ctx: Ctx
  why: Extract<LiveWhy, { kind: 'session' }>
  show?: () => void
}) {
  const { t } = useI18n()
  const [state, set] = useState<'asking' | 'gone'>()
  async function find() {
    set('asking')
    let session: StoredSession | null
    try {
      session = await memory.session(client, key)
    } catch {
      session = null
    }
    if (!session) return set('gone')
    set(undefined)
    ctx.openStored(session, ctx.a.id)
  }
  return (
    <button disabled={!!state} onClick={show ?? (() => void find())}>
      <Logo index={clients.indexOf(client)} />
      <span className="cut">{title || names[client]}</span>
      {state === 'gone' && <small>{t('memory.sessionGone')}</small>}
    </button>
  )
}
