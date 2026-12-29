import type { Plan, PlanWindow } from '@fledgent/contracts'
import { tokenSum } from '@fledgent/contracts'
import { ChevronDown } from 'lucide-react'
import { Chip } from '../../components/Chip'
import { ClientLogo } from '../../components/ClientLogo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { byUrgency } from './model'

const week = 7 * 24 * 60
/**
 * After this long the figures of a client are no longer shown as what is left now. An open page asks
 * sooner, so they get this old only while it is closed, or when the client does not answer.
 */
const current = 45 * 60000
/** Whether there is anything to show. A client can have no plan, or never have told anything. */
const told = (p: Plan) => !!(p.windows.length || p.credit)

/**
 * One line for each subscription, with the limit that needs attention first. A client
 * without a limit or credit has no line, so the list only grows with real subscriptions.
 * `asking`: the clients are looking up their figures now.
 */
export function Plans({ plans, asking }: { plans: Plan[]; asking: boolean }) {
  const { t, fmt } = useI18n()
  const known = plans
    .filter(told)
    .map((p) => ({ ...p, windows: [...p.windows].sort(byUrgency) }))
    .sort((a, b) => byUrgency(a.windows[0], b.windows[0]))
  const silent = plans.filter((p) => p.failed)
  // Until a client was asked for the first time, nobody knows whether it has a plan.
  const open = asking && !known.length && plans.some((p) => p.asks && !p.at && !p.tried)
  if (!known.length && !silent.length && !open) return null
  return (
    <section className="card limits" aria-label={t('costs.plans')}>
      {open && <small className="limitSilent">{t('costs.plansAsking')}</small>}
      {known.map((p) => (
        <PlanLine key={p.client} plan={p} asking={asking && p.asks} />
      ))}
      {silent.map((p) => (
        <small key={p.client} className="limitSilent">
          {p.at && told(p)
            ? t('costs.planFailed', { client: names[p.client], time: fmt.time(p.at) })
            : t('costs.planSilent', { client: names[p.client] })}
        </small>
      ))}
    </section>
  )
}

function PlanLine({ plan, asking }: { plan: Plan; asking: boolean }) {
  const { t, fmt } = useI18n()
  const { client, name, credit, resetsLeft, at } = plan
  const [first, ...others] = plan.windows
  const more = others.length + (first && credit ? 1 : 0)
  const old = !!at && Date.now() - at > current
  const doubt = old
    ? asking
      ? t('costs.limitAsking')
      : t('costs.limitAsOf', { time: fmt.time(at) })
    : undefined
  const state = { asking, doubt }
  return (
    <details>
      <summary className="limitLine">
        <span className="limitWho">
          <ClientLogo c={client} />
          {name && <Chip>{name[0].toUpperCase() + name.slice(1)}</Chip>}
        </span>
        {first ? (
          <Limit w={first} more={more} {...state} />
        ) : (
          credit && <Credit credit={credit} doubt={doubt} />
        )}
        <ChevronDown />
      </summary>
      <div className="limitMore">
        {first && <LimitNotes w={first} old={old} />}
        {others.map((w, i) => (
          <div key={i}>
            <div className="limitLine">
              <Limit w={w} {...state} />
            </div>
            <LimitNotes w={w} old={old} />
          </div>
        ))}
        {first && credit && (
          <div className="limitLine">
            <Credit credit={credit} />
          </div>
        )}
        <div className="limitNotes">
          <p>
            <span>{t('costs.plansNote')}</span>
            {!!resetsLeft && (
              <span>
                {t('costs.resetsLeft')}: {fmt.number(resetsLeft)}
              </span>
            )}
            {!!at && <span>{t('costs.planChecked', { time: fmt.time(at) })}</span>}
          </p>
        </div>
      </div>
    </details>
  )
}

type State = {
  /** The client is looking up new figures. */
  asking: boolean
  /** Why these figures may not be true any more. */
  doubt?: string
}
/** The cells of one limit. They line up with the limits of every other subscription. */
function Limit({ w, more = 0, asking, doubt }: { w: PlanWindow; more?: number } & State) {
  const { t, fmt } = useI18n()
  const span =
    w.minutes === null
      ? t('costs.limit')
      : w.minutes === week
        ? t('costs.limitWeek')
        : w.minutes % 1440 === 0
          ? t('costs.limitDays', { count: w.minutes / 1440 })
          : fmt.duration(w.minutes * 60)
  const label = w.scope ? span + ' · ' + w.scope : span
  const name = (
    <span className="limitName">
      {label}
      {more > 0 && (
        <em className="count" data-tip={t('costs.moreLimits', { count: more })}>
          +{more}
        </em>
      )}
    </span>
  )
  if (w.used === null)
    return (
      <>
        {name}
        <small className="limitWords">
          {asking
            ? t('costs.limitAsking')
            : t('costs.limitRestarted', { time: fmt.time(w.resets ?? 0) })}
        </small>
      </>
    )
  const left = Math.max(0, 100 - w.used),
    ends = w.pace?.runsOut,
    late = !doubt && (!left || !!ends)
  return (
    <>
      {name}
      <Used of={label} share={w.used / 100} late={late} old={!!doubt} />
      <b className="limitLeft" data-late={late} data-old={!!doubt}>
        {t('costs.limitLeft', { percent: fmt.percent(left / 100) })}
      </b>
      <small className="limitEnd" data-late={late}>
        {doubt ??
          (ends
            ? t('costs.limitEnds', { time: fmt.time(ends) })
            : w.resets !== null && t('costs.limitResets', { time: fmt.time(w.resets) }))}
      </small>
    </>
  )
}

/** Gray while there is enough. The color comes when it needs attention. */
function Used({
  of,
  share,
  late = false,
  old = false,
}: {
  of: string
  share: number
  late?: boolean
  old?: boolean
}) {
  return (
    <span
      className="meter"
      data-late={late}
      data-old={old}
      role="meter"
      aria-label={of}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(100 * share)}
    >
      <i style={{ width: Math.min(100, 100 * share) + '%' }} />
    </span>
  )
}

function Credit({ credit, doubt }: { credit: NonNullable<Plan['credit']>; doubt?: string }) {
  const { t, fmt } = useI18n()
  const { used, limit, balance, unlimited, currency } = credit
  const amount = (n: number) => (currency === 'USD' ? fmt.usd(n) : fmt.number(n))
  const words = [
    used !== null &&
      (limit === null
        ? t('costs.creditUsed', { used: amount(used) })
        : t('costs.creditOf', { used: amount(used), limit: amount(limit) })),
    balance !== null && t('costs.creditLeft', { left: amount(balance) }),
  ].filter(Boolean)
  return (
    <>
      <span className="limitName">{t('costs.credit')}</span>
      {used !== null && !!limit && <Used of={t('costs.credit')} share={used / limit} />}
      <small className="limitWords">
        {unlimited ? t('costs.creditUnlimited') : words.join(' · ') || t('costs.creditOn')}
        {doubt && ' · ' + doubt}
      </small>
    </>
  )
}

function LimitNotes({ w, old }: { w: PlanWindow; old: boolean }) {
  const { t, fmt } = useI18n()
  if (w.used === null) return null
  return (
    <div className="limitNotes">
      <p>
        <span>{t('costs.limitUsed', { percent: fmt.percent(w.used / 100) })}</span>
        {w.pace && !old && (
          <span>
            {w.pace.runsOut
              ? t('costs.paceRunsOut', { time: fmt.time(w.resets ?? 0) })
              : t('costs.paceFine', { percent: fmt.percent(w.pace.projected / 100) })}
          </span>
        )}
        {w.spent && tokenSum(w.spent.tokens) > 0 && (
          <span>
            {t('costs.limitSpent', {
              tokens: fmt.compact(tokenSum(w.spent.tokens)),
              usd: fmt.usd(w.spent.usd),
            })}
          </span>
        )}
      </p>
    </div>
  )
}
