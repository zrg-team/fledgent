import { LoaderCircle } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'

/** A number of sessions. Before the first look it is not 0 but unknown. */
export function SessionCount({
  count,
  reading,
  short,
}: {
  count: number
  reading: boolean
  /** Only the number. What it counts is in its title. */
  short?: boolean
}) {
  const { t, fmt } = useI18n()
  if (reading)
    return <LoaderCircle className="turning" size={14} role="img" aria-label={t('common.reading')} />
  const text = t('common.sessions', { count })
  return short ? <span title={text}>{fmt.number(count)}</span> : text
}
