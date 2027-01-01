import { useI18n } from '../../i18n/I18nProvider'
import { roughly } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'

/** How long ago something was, in its largest unit. */
export function Ago({ at }: { at: number }) {
  const { t, fmt } = useI18n()
  return (
    <time title={fmt.time(at)}>
      {useMoment((now) =>
        now - at < 60000 ? roughly(t, 0) : t('builds.ago', { time: roughly(t, now - at) }),
      )}
    </time>
  )
}
