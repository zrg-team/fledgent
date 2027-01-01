import type { Live, LiveContainers } from '@fledgent/contracts'
import type { Text } from '@fledgent/i18n'
import { memo } from 'react'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import type { Asking } from './asks/useAsking'
import { count, type Session } from './model'
import { wholeOf } from './resources'
import { runs } from './runs'

/** How many agents work, and what they have started. */
export const Totals = memo(function Totals({
  live,
  sessions,
  containers,
  asking,
  problem,
}: {
  live: Live
  sessions: Session[]
  containers?: LiveContainers
  asking: Asking
  problem?: Text
}) {
  const { t, fmt } = useI18n()
  const all = wholeOf(live, sessions, containers)
  const boxes = containers?.containers.filter(runs).length ?? 0
  const { working, waiting, resting, unknown, kinds } = count(sessions)
  return (
    <>
      <span className="rnLive" data-off={!!problem}>
        <i />
        {t(problem ? 'running.paused' : 'running.live')}
      </span>
      {waiting > 0 &&
        (asking.list.length ? (
          <button className="rnAsk" data-tip={t('running.askShow')} onClick={() => asking.next()}>
            {t('running.countWaiting', { count: waiting })}
          </button>
        ) : (
          <span className="rnAsk">{t('running.countWaiting', { count: waiting })}</span>
        ))}
      {(working > 0 || (!waiting && !resting && !unknown)) && (
        <Fact>{t('running.countWorking', { count: working })}</Fact>
      )}
      {resting > 0 && <Fact>{t('running.countResting', { count: resting })}</Fact>}
      {unknown > 0 && <Fact>{t('running.countUnknown', { count: unknown })}</Fact>}
      {all.count > 0 && <Fact>{t('running.processes', { count: all.count })}</Fact>}
      {boxes > 0 && <Fact>{t('containers.count', { count: boxes })}</Fact>}
      {all.memory > 0 && <Fact>{fmt.bytes(all.memory)}</Fact>}
      {kinds.map((x) => (
        <Fact key={x.kind}>{t(`running.kind_${x.kind}`, { count: x.count })}</Fact>
      ))}
    </>
  )
})
