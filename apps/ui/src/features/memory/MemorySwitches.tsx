import type { Memory } from '@fledgent/contracts'
import { Share2, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AppCtx, Ctx } from '../../app/context'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { connected } from '../../lib/agent'
import { namesOf } from '../../lib/clients'
import { apartOf } from './apart'
import { TidyState } from './tidy/TidyState'
import { useAutoTidy } from './tidy/useAutoTidy'
import { useSharing } from './useSharing'

/**
 * What happens to the memories of a project without a question. It stands out from the list above it,
 * and says so when some clients do not know what the others do.
 */
export function MemorySwitches({
  ctx,
  list,
  pointed,
  showTidy,
}: {
  ctx: Ctx
  list: readonly Memory[]
  /** A click elsewhere has just led here. */
  pointed: boolean
  showTidy: () => void
}) {
  const { t, fmt } = useI18n()
  const share = useSharing(ctx),
    tidy = useAutoTidy(ctx),
    apart = share.on ? undefined : apartOf(list, connected(ctx.a))
  return (
    <section
      className="memAuto"
      aria-label={t('overview.byItself')}
      data-apart={!!apart || undefined}
      data-pointed={pointed || undefined}
    >
      <Switch
        icon={apart ? TriangleAlert : Share2}
        name={t('memory.share')}
        on={share.on}
        busy={share.busy}
        flip={() => void share.set(!share.on)}
      >
        {apart && (
          <small className="memApart">
            {t('memory.apart', { count: apart.count, clients: fmt.list(namesOf(apart.without)) })}
          </small>
        )}
        <small>{t(share.on ? 'memory.shareOn' : apart ? 'memory.shareAll' : 'memory.shareOff')}</small>
      </Switch>
      <Switch
        icon={Sparkles}
        name={t('tidy.auto')}
        on={tidy.on}
        busy={tidy.busy}
        flip={() => void tidy.set(!tidy.on)}
      >
        {tidy.on ? <TidyState id={ctx.a.id} open={showTidy} /> : <small>{t('memory.tidyAuto')}</small>}
      </Switch>
    </section>
  )
}

/**
 * One memory for all clients, for all projects at once. It is on when each of them has it, so it never
 * says something else than their own switches.
 */
export function ShareEverywhere({ ctx }: { ctx: AppCtx }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const { agents } = ctx.db,
    count = agents.filter((a) => a.sync?.share).length,
    all = count === agents.length
  if (!agents.length) return null
  async function flip() {
    setBusy(true)
    // One that fails keeps none of the others from it.
    for (const { id, version, sync } of agents)
      if (!!sync?.share === all)
        await ctx.remember({ op: 'syncShare', id, version, on: !all }, true).catch(ctx.fail)
    setBusy(false)
  }
  return (
    <section className="memAuto" aria-label={t('memory.share')}>
      <Switch icon={Share2} name={t('memory.share')} on={all} busy={busy} flip={() => void flip()}>
        <small>
          {t('memory.shareCount', { count, total: agents.length })}{' '}
          {t(all ? 'memory.shareKnown' : 'memory.shareAll')}
        </small>
      </Switch>
    </section>
  )
}

function Switch({
  icon: Icon,
  name,
  on,
  busy,
  flip,
  children,
}: {
  icon: LucideIcon
  name: string
  on: boolean
  busy: boolean
  flip: () => void
  children: ReactNode
}) {
  return (
    <div data-on={on || undefined}>
      <Icon />
      <div>
        <b>{name}</b>
        {children}
      </div>
      <Toggle label={name} on={on} disabled={busy} flip={flip} />
    </div>
  )
}
