import type { LiveService } from '@fledgent/contracts'
import { Plug } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { servicesPort, type Open } from './nodes'
import { isOpen } from './services'

const shown = 8

/** What the project uses and does not own, such as a database of this computer. */
export const ServicesNode = memo(function ServicesNode({
  list,
  port,
  open,
}: {
  list: LiveService[]
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  return (
    <button
      className="node rnOutside"
      {...port(servicesPort)}
      data-move={servicesPort}
      onClick={() => open({ pane: 'services' })}
    >
      <span className="rnOutsideHead">
        <Plug />
        <b>{t('services.title')}</b>
      </span>
      {list.slice(0, shown).map((s) => (
        <span
          className="rnPill"
          key={s.id}
          data-mood={isOpen(s) ? 'on' : 'off'}
          data-glide={'service ' + s.id}
          title={[s.name, s.program, s.id].filter(Boolean).join(' · ')}
        >
          <i className="rnDot" aria-hidden="true" />
          <b className="cut">{s.name ?? s.program ?? t('services.noName')}</b>
          <code>{s.host ? s.id : ':' + s.port}</code>
        </span>
      ))}
      {list.length > shown && (
        <span className="rnPill">{t('running.more', { count: list.length - shown })}</span>
      )}
    </button>
  )
})
