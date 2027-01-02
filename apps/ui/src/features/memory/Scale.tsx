import type { CSSProperties } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** What the colors of the graph say, with three dots as an example. */
export function Scale({ of, used }: { of: readonly string[]; used: boolean }) {
  const { t } = useI18n()
  const [from, middle, to] = of
  return (
    <span
      className="memScale"
      data-used={used || undefined}
      data-tip={t(used ? 'memoryUse.scaleTip' : 'memory.scaleTip')}
    >
      <i style={{ '--from': from, '--middle': middle, '--to': to } as CSSProperties} />
      {t(used ? 'memoryUse.scale' : 'memory.scale')}
    </span>
  )
}
