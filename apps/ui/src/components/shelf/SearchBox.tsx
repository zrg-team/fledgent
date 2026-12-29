import { Search, X } from 'lucide-react'
import type { FormEvent, Ref } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

export function SearchBox({
  label,
  placeholder,
  value,
  change,
  clear,
  clearable = !!value,
  submit,
  note,
  first,
  ref,
}: {
  label: string
  placeholder: string
  value: string
  change: (value: string) => void
  clear: () => void
  clearable?: boolean
  /** Without it, the list follows every letter. */
  submit?: () => void
  /** What is good to know before the first letter. */
  note?: string
  /** It comes before the filters beside it when there is little room. */
  first?: boolean
  ref?: Ref<HTMLInputElement>
}) {
  const { t } = useI18n()
  return (
    <form
      className="field shelfSearch"
      role="search"
      data-first={first || undefined}
      data-tip={note}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        submit?.()
      }}
    >
      <Search />
      <input
        ref={ref}
        aria-label={label}
        aria-description={note}
        placeholder={placeholder}
        maxLength={400}
        value={value}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          // The next one leaves the field.
          if (e.key !== 'Escape' || !clearable) return
          e.stopPropagation()
          clear()
        }}
      />
      {clearable && (
        <button type="button" aria-label={t('common.clearSearch')} onClick={clear}>
          <X />
        </button>
      )}
    </form>
  )
}
