import type { Live, LiveBuilds, LiveContainers, LiveSource } from '@fledgent/contracts'
import type { Text } from '@fledgent/i18n'
import { memo } from 'react'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import type { Asking } from './asks/useAsking'
import { isOfOthers, isOn, toLookAt } from './builds'
import type { Open } from './nodes'
import { runs } from './runs'
import { count, type Session } from './model'
import { wholeOf } from './resources'
import { conflictsOf } from './source'

/** How many agents work, and what they have started. */
export const Totals = memo(function Totals({
  live,
  sessions,
  containers,
  builds,
  source,
  asking,
  problem,
  open,
}: {
  live: Live
  sessions: Session[]
  containers?: LiveContainers
  builds?: LiveBuilds
  source?: LiveSource
  asking: Asking
  problem?: Text
  open: Open
}) {
  const { t, fmt } = useI18n()
  const all = wholeOf(live, sessions, containers)
  const boxes = containers?.containers.filter(runs).length ?? 0
  const look = builds ? toLookAt(builds) : []
  const torn = source?.places.filter((p) => conflictsOf(p)) ?? []
  const ci = builds?.runs.filter((b) => isOn(b) && !isOfOthers(b) && !look.includes(b)).length ?? 0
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
      {look.length > 0 && (
        <button
          className="rnAsk"
          onClick={() => open(look[1] ? { pane: 'builds' } : { pane: 'build', id: look[0]!.id })}
        >
          {t(look.every((b) => b.state === 'failed') ? 'builds.failed' : 'builds.look', {
            count: look.length,
          })}
        </button>
      )}
      {torn.length > 0 && (
        <button className="rnAsk" onClick={() => open({ pane: 'source', tree: torn[0]!.id })}>
          {t('source.conflicts', { count: torn.reduce((n, p) => n + conflictsOf(p), 0) })}
        </button>
      )}
      {(working > 0 || (!waiting && !resting && !unknown)) && (
        <Fact>{t('running.countWorking', { count: working })}</Fact>
      )}
      {resting > 0 && <Fact>{t('running.countResting', { count: resting })}</Fact>}
      {unknown > 0 && <Fact>{t('running.countUnknown', { count: unknown })}</Fact>}
      {all.count > 0 && <Fact>{t('running.processes', { count: all.count })}</Fact>}
      {boxes > 0 && <Fact>{t('containers.count', { count: boxes })}</Fact>}
      {ci > 0 && <Fact>{t('builds.running', { count: ci })}</Fact>}
      {all.memory > 0 && <Fact>{fmt.bytes(all.memory)}</Fact>}
      {kinds.map((x) => (
        <Fact key={x.kind}>{t(`running.kind_${x.kind}`, { count: x.count })}</Fact>
      ))}
    </>
  )
})
