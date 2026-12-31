import { useI18n } from '../../i18n/I18nProvider'

type Counts = { more: number | null; less: number | null; partial?: boolean; act?: () => void }

/** Lines that came and went. Nobody knows them for a picture. */
export function Count({ more, less, partial, act }: Counts) {
  const { t, fmt } = useI18n()
  if (more === null || less === null) return null
  const note = partial ? t('running.partialLines') : undefined
  return (
    <span className="rnCount" data-tip={note} onClick={partial ? act : undefined}>
      {(more > 0 || !less) && <i data-tone="more">+{fmt.number(more)}</i>}
      {less > 0 && <i data-tone="less">−{fmt.number(less)}</i>}
      {note && <span aria-label={note}>*</span>}
    </span>
  )
}
