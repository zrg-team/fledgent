import type { Text } from '@fledgent/i18n'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { count, type Session } from './model'

/** How many agents work, and what they have started. */
export function Totals({ sessions, problem }: { sessions: Session[]; problem?: Text }) {
  const { t } = useI18n()
  const { working, waiting, resting, kinds } = count(sessions)
  return (
    <>
      <span className="rnLive" data-off={!!problem}>
        <i />
        {t(problem ? 'running.paused' : 'running.live')}
      </span>
      {waiting > 0 && <span className="rnAsk">{t('running.countWaiting', { count: waiting })}</span>}
      {(working > 0 || !waiting) && <Fact>{t('running.countWorking', { count: working })}</Fact>}
      {resting > 0 && <Fact>{t('running.countResting', { count: resting })}</Fact>}
      {kinds.map((x) => (
        <Fact key={x.kind}>{t(`running.kind_${x.kind}`, { count: x.count })}</Fact>
      ))}
    </>
  )
}
