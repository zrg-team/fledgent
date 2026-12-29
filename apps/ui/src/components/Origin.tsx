import { type Note, clients } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'
import { ClientLogo } from './ClientLogo'

/** Where a convention is from: the clients in whose sessions it was found, or else what named it. */
export function Origin({ n }: { n: Note }) {
  const { t } = useI18n()
  const list = clients.filter((c) => n.sessions.some((s) => s.startsWith(c + '-')))
  return (
    <span className="origin">
      {list.length ? (
        list.map((c) => (
          <span key={c}>
            <ClientLogo c={c} />
          </span>
        ))
      ) : (
        <span>{n.resource || t(`common.origin_${n.source}`)}</span>
      )}
      {n.sessions.length > 0 && <span>{t('common.sessions', { count: n.sessions.length })}</span>}
    </span>
  )
}
