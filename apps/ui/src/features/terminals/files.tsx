import { createContext, type ReactNode, use } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { mac } from '../../lib/keys'
import type { Hit } from '../../lib/names'

/** The files of the session whose conversation is shown, and the way to open one. */
export const Files = createContext<{
  find: (name: string, image?: number) => Hit | undefined
  open: (hit: Hit, external: boolean) => void
}>({
  find: () => undefined,
  open: () => {},
})
/** A name or link in a conversation. */
export function FileName({ text, children }: { text: string; children: ReactNode }) {
  const { t } = useI18n()
  const { find, open } = use(Files)
  const hit = find(text)
  if (!hit) return children
  return (
    <button
      className="tkFile"
      title={hit.external ? t('preview.defaultHint', { key: mac ? '⌘' : 'Ctrl' }) : hit.path}
      onClick={(e) => open(hit, e.ctrlKey || e.metaKey)}
    >
      {children}
    </button>
  )
}
