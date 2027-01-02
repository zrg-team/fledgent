import type { Client, Plan, PlanWindow } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { useI18n } from '../../i18n/I18nProvider'
import { byUrgency, creditAmount, limitName, planIsOld, remaining } from '../costs/model'
import { connected, hurdle, hurdles, type Reveal } from '../overview/model'
import { AddClient } from './AddClient'
import type { ClientWork } from './useClientWork'

type Health = { ctx: Ctx; plans?: Plan[]; asking: boolean; work: ClientWork }

export function ClientHealth({ ctx, work, reveal, ...limits }: Health & { reveal: Reveal }) {
  const { t } = useI18n()
  const own = connected(ctx.a)
  return (
    <section className="clientHealth card" aria-label={t('overview.clients')}>
      <header>
        <strong>
          {t('overview.clients')} · {own.length}
        </strong>
        <AddClient ctx={ctx} />
      </header>
      {!own.length && <small>{t('overview.noClient')}</small>}
      <div className="clientList" role="list">
        {own.map((c) => (
          <div key={c} data-client={c} role="listitem">
            <ClientInfo {...{ ctx, work, reveal, c }} {...limits} />
          </div>
        ))}
      </div>
    </section>
  )
}

export function ClientInfo({ c, reveal, work, ...health }: Health & { c: Client; reveal?: Reveal }) {
  const { t } = useI18n()
  const why = hurdle(health.ctx.a, c)
  const name = (
    <>
      <ClientLogo c={c} />
      <small data-warning={!!why || undefined}>{t(why ? hurdles[why] : 'common.state_ready')}</small>
    </>
  )
  return (
    <>
      <div className="clientIdentity">
        {reveal ? (
          <button onClick={() => reveal(['client-' + c], 'dest-' + c)}>{name}</button>
        ) : (
          <strong>{name}</strong>
        )}
      </div>
      <WorkCount c={c} work={work} />
      <Allowance {...health} c={c} />
    </>
  )
}

export function WorkCount({ c, work }: { c: Client; work: ClientWork }) {
  const { t } = useI18n()
  const { total, active, sessions } = work.counts[c]
  if (work.status === 'off')
    return (
      <small>
        {t('tasks.tasksIsOff')}
        {work.live && ' · ' + t('common.sessions', { count: sessions })}
      </small>
    )
  if (work.status !== 'ready')
    return <small>{t(work.status === 'error' ? 'tasks.readError' : 'common.reading')}</small>
  return (
    <small className="clientWork" data-tip={t('overview.linkedTasks')}>
      {t('overview.clientTasks', { count: total })}
      {work.live && total > 0 && (
        <b data-active={active > 0 || undefined}> · {t('overview.activeTasks', { count: active })}</b>
      )}
      {work.live && ' · ' + t('common.sessions', { count: sessions })}
    </small>
  )
}

/** Account limits, separate from project costs. Never turn a missing or reset figure into 100%. */
export function Allowance({ ctx, plans, asking, c }: Omit<Health, 'work'> & { c: Client }) {
  const { t, fmt } = useI18n()
  const plan = plans?.find((p) => p.client === c)
  const { at, credit, windows = [], failed } = plan ?? {}
  const old = failed || planIsOld(at ?? null)
  const checking = asking && (!plan || plan.asks)
  const now = Date.now()
  const current = windows
    .filter(
      (w): w is PlanWindow & { used: number } =>
        w.used !== null && (w.resets === null || w.resets > now),
    )
    .sort(byUrgency)
  const left = credit?.unlimited
    ? t('costs.creditUnlimited')
    : credit && credit.balance !== null
      ? t('costs.creditLeft', { left: creditAmount(credit, credit.balance, fmt) })
      : undefined
  const known = !!current.length || !!left
  return (
    <button
      className="clientAllowance"
      data-old={old || undefined}
      data-tip={t('costs.plansNote') + ' · ' + t('overview.openPage', { page: t('costs.plans') })}
      aria-description={t('costs.plansNote')}
      onClick={() => ctx.go('machineCosts')}
    >
      {current.map((w, i) => (
        <span key={i} data-warning={(!old && (w.used >= 100 || !!w.pace?.runsOut)) || undefined}>
          {limitName(w, t, fmt)} <b>{remaining(w.used, t, fmt)}</b>
        </span>
      ))}
      {left && (
        <span data-warning={(!old && !credit?.unlimited && credit?.balance === 0) || undefined}>
          {t('costs.credit')} <b>{left}</b>
        </span>
      )}
      {!known && <span>{t(checking ? 'costs.limitAsking' : 'overview.noCredit')}</span>}
      {known && old && (
        <span>
          {checking
            ? t('costs.limitAsking')
            : at
              ? t('costs.limitAsOf', { time: fmt.time(at) })
              : t('overview.unavailable')}
        </span>
      )}
    </button>
  )
}
