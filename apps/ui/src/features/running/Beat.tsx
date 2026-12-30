import { useI18n } from '../../i18n/I18nProvider'
import { sign } from '../../lib/sign'

const high = 14,
  wide = 3,
  step = 5

/** A bar with round ends, which stands on the lower edge. */
function bar(i: number, part: number) {
  const height = part * high,
    r = Math.min(wide, height) / 2,
    [across, up] = [wide - 2 * r, height - 2 * r].map((n) => +n.toFixed(2))
  const turn = (x: number, y: number) => `a${r} ${r} 0 0 1 ${x} ${y}`
  return `M${i * step + r} ${high - height}h${across}${turn(r, r)}v${up}${turn(-r, r)}h${-across}${turn(-r, -r)}v${-up}${turn(r, -r)}z`
}

/**
 * How busy the last ten minutes were. The newest bar is on the right and moves. The others are two
 * shapes, because a page can have hundreds of them.
 */
export function Beat({ beat, live, bars = 30 }: { beat: number[]; live: boolean; bars?: number }) {
  const { t } = useI18n()
  const shown = beat.slice(-bars),
    top = Math.log(1 + Math.max(6, ...shown)),
    still = live ? shown.slice(0, -1) : shown
  const shape = (busy: boolean) =>
    still
      .map((n, i) => (n > 0 === busy ? bar(i, n ? 0.2 + (0.8 * Math.log(1 + n)) / top : 0.08) : ''))
      .join('')
  return (
    <span className="rnBeat" role="img" aria-label={t('running.beat')} ref={sign}>
      {still.length > 0 && (
        <svg width={still.length * step - (step - wide)} height={high}>
          <path d={shape(false)} />
          <path data-on d={shape(true)} />
        </svg>
      )}
      {live && shown.length > 0 && <i />}
    </span>
  )
}
