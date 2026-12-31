import type { EditorView } from 'prosemirror-view'
import { useRef, useState, type RefObject } from 'react'
import { Writing } from '../../components/writing/Writing'
import { useI18n } from '../../i18n/I18nProvider'
import { follow, Mentions, trigger, type Trigger } from './Mentions'
import type { Work } from './work'

type Props = {
  w: Work
  name: string
  value: string
  change: (value: string, group: object) => void
  pick?: (name: string) => void
  editor: RefObject<EditorView | null>
}

/** The text of a task. With `@` it leads to files, sessions and other tasks. */
export function Description({ w, name, value, change, pick, editor }: Props) {
  const { t } = useI18n()
  const original = useRef({ text: value })
  const [at, menu] = useState<Trigger>()
  const [missing, unavailable] = useState(false)
  const keys = useRef<((e: KeyboardEvent) => boolean) | undefined>(undefined)
  return (
    <Writing
      editor={editor}
      value={value}
      label={t('tasks.taskDescription')}
      placeholder={t('tasks.addADescription')}
      change={(text) => {
        change(text, original.current)
        unavailable(false)
      }}
      entered={() => (original.current = { text: value })}
      moved={(view) => menu(view?.hasFocus() && !view.composing ? trigger(view) : undefined)}
      keys={(e, view) => {
        if (keys.current?.(e)) return true
        if (e.key !== 'Escape') return false
        // The text is as it was before.
        change(original.current.text, original.current)
        view.dom.blur()
        return true
      }}
      clicked={({ type, attrs }) => {
        if (type.name !== 'mention' || !pick) return false
        unavailable(follow(w, attrs.kind, attrs.id, pick) === false)
        return true
      }}
    >
      {missing && <small role="status">{t('tasks.mentionGone')}</small>}
      {editor.current && at && (
        <Mentions
          view={editor.current}
          w={w}
          current={name}
          at={at}
          keys={keys}
          dismiss={() => menu(undefined)}
        />
      )}
    </Writing>
  )
}
