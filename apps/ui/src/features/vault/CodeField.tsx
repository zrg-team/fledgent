import { useI18n } from '../../i18n/I18nProvider'

export function CodeField({
  name = 'passphrase',
  label,
  newCode = false,
}: {
  name?: string
  label: string
  newCode?: boolean
}) {
  const { t } = useI18n()
  return (
    <label>
      {label}
      <input
        type="password"
        name={name}
        minLength={10}
        maxLength={256}
        autoComplete={newCode ? 'new-password' : 'off'}
        placeholder={newCode ? t('vault.codeHint') : t('vault.codePlaceholder')}
        required
      />
    </label>
  )
}
