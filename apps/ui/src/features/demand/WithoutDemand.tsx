import { loadsOnDemand, needOnDemand } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { serverTitle } from '../../lib/servers'
import { toolCount } from '../../lib/toolCount'
import { inUse } from '../../lib/ways'

/**
 * What is different for the MCP servers of a project while they are not loaded on demand: each client
 * starts them itself, so their tools can take room in every request, and a few have to wait.
 */
export function WithoutDemand({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const on = a.freehand?.routes?.filter((r) => inUse(a, r)) ?? []
  if (loadsOnDemand(a) || !on.length) return null
  const waits = needOnDemand(a),
    tools = on.filter((r) => !waits.includes(r)).reduce((n, r) => n + (toolCount(r) ?? 0), 0)
  const turnOn = (
    <button className="link" onClick={() => void send({ op: 'onDemand', enabled: true })}>
      {t('demand.turnOn')}
    </button>
  )
  async function turnOff() {
    for (const { key } of waits) if (!(await send({ op: 'route', key, enabled: false }))) return
  }
  return (
    <>
      {!!waits.length && (
        <Notice kind="warn">
          {t('demand.waits', { names: fmt.list(waits.map((r) => serverTitle(r, t))) })} {turnOn}
          {' · '}
          <button className="link" onClick={() => void turnOff()}>
            {t('demand.turnThemOff', { count: waits.length })}
          </button>
        </Notice>
      )}
      {on.length > waits.length && (
        <Notice>
          {t('demand.direct')} {!!tools && t('demand.directTools', { count: tools })}{' '}
          {!waits.length && turnOn}
        </Notice>
      )}
    </>
  )
}
