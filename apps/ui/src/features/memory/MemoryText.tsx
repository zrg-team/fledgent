import type { MemoryFull } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { Files } from '../terminals/files'
import { Markdown, Names } from '../terminals/Markdown'

const plain = (name: string) => name.toLowerCase().replace(/\.md$/, '')

/** The text of a memory. The names of other ones in it lead there. */
export function MemoryText({
  full,
  text = full.text,
  open,
}: {
  full: MemoryFull
  /** The part to show. */
  text?: string
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const linked = (name: string) => full.links.find((l) => plain(l.name) === plain(name.trim()))
  const named = (name: string): ReactNode => {
    const to = linked(name)
    if (to)
      return (
        <button className="tkFile memLink" onClick={() => open(to.id)}>
          {to.title}
        </button>
      )
    if (full.missing.some((m) => plain(m) === plain(name.trim())))
      return (
        <span className="memUnwritten" title={t('memory.unwritten', { names: name })}>
          {name}
        </span>
      )
    return undefined
  }
  const files = {
    find: (name: string) => {
      const to = linked(name.trim())
      return to && { path: to.id }
    },
    open: ({ path }: { path?: string }) => path && open(path),
  }
  return (
    <div className="memText">
      <Names value={named}>
        <Files value={files}>
          <Markdown text={text} />
        </Files>
      </Names>
    </div>
  )
}
