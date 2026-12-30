import type { LiveRun } from '@fledgent/contracts'
import { useI18n } from '../../../i18n/I18nProvider'
import { sourceOfRun } from '../../terminals/OwnRunPane'
import { nameOfSource } from '../../terminals/source'
import { Talk } from '../../terminals/Talk'
import type { Session } from '../model'

/** A read-only view that follows the session, or the newest question of a run. */
export function SessionTalk({ s, run }: { s: Session; run?: LiveRun }) {
  const { t } = useI18n()
  const from = run ? sourceOfRun(run) : s.key && { client: s.client, key: s.key }
  if (!from) return <p className="rnNoText">{t('tidy.preparing')}</p>
  return (
    <div className="rnTalk">
      <Talk
        key={nameOfSource(from)}
        from={from}
        works={s.state === 'working' && !s.ended ? s.since : undefined}
        ended={!!s.ended}
      />
    </div>
  )
}
