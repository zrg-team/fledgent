import type { LiveBuild } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'

/** The CI runs about a commit that are known here. What has gone wrong comes first. */
export function runsAbout(runs: LiveBuild[] | undefined, commit: string) {
  const rank = { failed: 0, waiting: 1, running: 2, queued: 3, cancelled: 4, passed: 5, skipped: 6 }
  return (runs ?? [])
    .filter((b) => commit.startsWith(b.commit) || b.commit.startsWith(commit))
    .sort((a, b) => rank[a.state] - rank[b.state])
}
const moods = { failed: 'look', waiting: 'look', running: 'on', queued: 'on', passed: 'good' } as const

/** Whether CI has accepted a commit, as a dot beside it. */
export function RunDot({ runs, commit }: { runs?: LiveBuild[]; commit: string }) {
  const { t } = useI18n()
  const worst = runsAbout(runs, commit)[0]
  const mood = worst && moods[worst.state as keyof typeof moods]
  if (!worst || !mood) return null
  const label = worst.name + ': ' + t(`builds.state_${worst.state}`)
  return (
    <span className="rnRun" data-mood={mood} data-tip={label} role="img" aria-label={label}>
      <i className="rnDot" aria-hidden="true" />
    </span>
  )
}
