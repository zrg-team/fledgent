import { Search } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { mac } from '../../lib/keys'
import type { FindIn } from './find'

/** Opens the search in a conversation, or closes it. */
export function FindButton({
  find,
  before,
}: {
  find: FindIn
  /** Makes room for it first. */
  before?: () => void
}) {
  const { t } = useI18n()
  if (!find.able) return null
  const label = t('terminals.find')
  return (
    <button
      className="iconBtn"
      aria-label={label}
      data-tip={label + (mac ? ' (⌘ F)' : ' (Ctrl+Shift+F)')}
      aria-pressed={find.searching}
      onClick={() => {
        if (find.searching) return find.close()
        before?.()
        find.open()
      }}
    >
      <Search />
    </button>
  )
}
