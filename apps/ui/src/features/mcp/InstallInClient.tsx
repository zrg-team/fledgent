import { clientFacts, type Route } from '@fledgent/contracts'
import { Download } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'

/**
 * Has a client keep a server of Fledgent in its own settings. This is the only place in the app that
 * changes such settings, so it says so, and nothing else ever leads to it by itself.
 */
export function InstallInClient({ ctx, r }: { ctx: Ctx; r: Route }) {
  const { t } = useI18n()
  const there = clientsHere(ctx.a).flatMap((c) => {
    const { keepsServersFor: place } = clientFacts[c]
    return place && !r.twins?.includes(c) ? [{ c, place }] : []
  })
  // Its key and its limits are only in Fledgent.
  if (r.origin !== 'local' || r.bound || r.issue || !there.length) return null
  return (
    <details className="installIn">
      <summary>{t('mcp.inClient')}</summary>
      <p>{t('mcp.inClientNote')}</p>
      {there.map(({ c, place }) => (
        <div key={c}>
          <button
            className="btn"
            disabled={ctx.working}
            onClick={() => void ctx.send({ op: 'installServer', key: r.key, client: c })}
          >
            <Download />
            {t('mcp.installIn', { client: names[c] })}
          </button>
          <small>{t(`mcp.savedFor_${place}`)}</small>
        </div>
      ))}
      <small>{t('mcp.inClientStays')}</small>
    </details>
  )
}
