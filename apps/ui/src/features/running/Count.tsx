import { useI18n } from '../../i18n/I18nProvider'

/** Lines that came and went. Nobody knows them for a picture. */
export function Count({ more, less }: { more: number | null; less: number | null }) {
  const fmt = useI18n().fmt.number
  if (more === null || less === null) return null
  return (
    <span className="rnCount">
      {(more > 0 || !less) && <i data-tone="more">+{fmt(more)}</i>}
      {less > 0 && <i data-tone="less">−{fmt(less)}</i>}
    </span>
  )
}
