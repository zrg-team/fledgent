import type { CSSProperties } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** What the colors of the graph say, with three dots as an example. */
export function Scale({ of }: { of: readonly string[] }) {
  const { t } = useI18n()
  const [from, middle, to] = of
  return (
    <span className="memScale" data-tip={t('memory.scaleTip')}>
      <i style={{ '--from': from, '--middle': middle, '--to': to } as CSSProperties} />
      {t('memory.scale')}
    </span>
  )
}
