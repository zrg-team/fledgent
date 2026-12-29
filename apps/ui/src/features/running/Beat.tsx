import type { CSSProperties } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** How busy the last ten minutes were. The newest bar is on the right and moves. */
export function Beat({ beat, live, bars = 30 }: { beat: number[]; live: boolean; bars?: number }) {
  const { t } = useI18n()
  const shown = beat.slice(-bars)
  const top = Math.log(1 + Math.max(6, ...shown))
  return (
    <span className="rnBeat" data-live={live} role="img" aria-label={t('running.beat')}>
      {shown.map((n, i) => (
        <i
          key={i}
          data-on={n > 0}
          style={
            {
              '--h': n ? 0.2 + (0.8 * Math.log(1 + n)) / top : 0.08,
            } as CSSProperties
          }
        />
      ))}
    </span>
  )
}
