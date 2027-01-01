import type { LiveBuild } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'

/** How long a CI run takes already, or how long ago it has ended. */
export function Since({ b: { since, ended } }: { b: LiveBuild }) {
  const { t } = useI18n()
  return (
    <time>
      {useMoment((now) =>
        ended === null ? elapsed(t, now - since) : t('builds.ago', { time: elapsed(t, now - ended) }),
      )}
    </time>
  )
}
