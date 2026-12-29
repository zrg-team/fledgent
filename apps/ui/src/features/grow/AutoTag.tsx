import { useI18n } from '../../i18n/I18nProvider'

/** Marks what the agent wrote by itself. */
export function AutoTag({ of }: { of: { auto?: boolean } }) {
  const { t } = useI18n()
  return of.auto ? (
    <span className="autoTag" title={t('grow.tagHint')}>
      {t('grow.tag')}
    </span>
  ) : null
}
