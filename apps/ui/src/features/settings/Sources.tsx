import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { Meter } from '../../components/Meter'
import { SessionCount } from '../../components/SessionCount'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { names } from '../../lib/clients'
import { clientsHere, worked } from '../../lib/here'

/** How many sessions of each client the agent has read here. */
export function Sources({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { scan } = ctx.a,
    all = total(ctx.a)
  return (
    <section className="card pad">
      <h2>{t('settings.sessionsHere')}</h2>
      <div className="sources">
        {clientsHere(ctx.a, worked([ctx.a])).map((c) => (
          <div key={c}>
            <span className="flex">
              <ClientLogo c={c} />
            </span>
            <Meter client={c} value={all ? scan.totals[c] / all : 0} />
            <b>
              {scan.missing.includes(c) ? (
                t('settings.sourceMissing')
              ) : (
                <SessionCount count={scan.totals[c]} reading={ctx.firstRead} />
              )}
            </b>
          </div>
        ))}
      </div>
      <small>
        {[
          scan.skipped > 0 && t('settings.skipped', { count: scan.skipped }),
          scan.missing.length > 0 &&
            t('settings.unread', { clients: scan.missing.map((c) => names[c]).join(', ') }),
          t('settings.localHistory'),
        ]
          .filter(Boolean)
          .join(' ')}
      </small>
    </section>
  )
}
