import { Check, Link2, Unlink } from 'lucide-react'
import { TextSelection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { above } from '../../lib/above'
import { anchored } from './anchored'
import { web } from './markdown'

/** A caret inside a link edits that link. A selection creates a new one. */
export function selectLink(view: EditorView) {
  const { state } = view
  const { empty, $from } = state.selection
  if (!empty) return
  const paragraph = $from.parent
  const type = state.schema.marks.link
  const mark = type.isInSet($from.nodeAfter?.marks || []) || type.isInSet($from.nodeBefore?.marks || [])
  if (!mark) return
  let left = $from.index(),
    right = left
  while (left > 0 && mark.isInSet(paragraph.child(left - 1).marks)) left--
  while (right < paragraph.childCount && mark.isInSet(paragraph.child(right).marks)) right++
  view.dispatch(
    state.tr.setSelection(
      TextSelection.create(state.doc, $from.posAtIndex(left), $from.posAtIndex(right)),
    ),
  )
}
export function setLink(view: EditorView, url: string) {
  const { state } = view
  const { from, to } = state.selection
  const link = state.schema.marks.link
  const tr = state.tr.removeMark(from, to, link)
  if (url) {
    const mark = link.create({ href: url })
    if (from === to) tr.replaceSelectionWith(state.schema.text(url, [mark]), false)
    else tr.addMark(from, to, mark)
  }
  view.dispatch(tr.removeStoredMark(link).scrollIntoView())
}
/** The address of the selected text. `away` says that somebody went on somewhere else on the page. */
export function LinkEntry({
  view,
  close,
  away,
}: {
  view: EditorView
  close: () => void
  away: () => void
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLFormElement>(null)
  const { from, $from } = view.state.selection
  const old = $from.nodeAfter?.marks.find((m) => m.type.name === 'link')?.attrs.href
  const [url, set] = useState<string>(old || '')
  useLayoutEffect(() => anchored(ref.current!, view, from), [view, from])
  function finish(href?: string) {
    if (href !== undefined) setLink(view, href)
    close()
    view.focus()
  }
  return createPortal(
    <form
      ref={ref}
      className="ftLinkEntry"
      onSubmit={(e) => {
        e.preventDefault()
        if (web(url.trim())) finish(url.trim())
      }}
      onBlur={({ currentTarget, relatedTarget, target }) => {
        // Somebody can fetch the address from another window.
        if (currentTarget.contains(relatedTarget) || document.activeElement === target) return
        close()
        if (!view.dom.contains(relatedTarget)) away()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') {
          e.preventDefault()
          finish()
        }
      }}
    >
      <Link2 />
      <input
        autoFocus
        aria-label={t('tasks.linkAddress')}
        placeholder="https://"
        value={url}
        onChange={(e) => set(e.target.value)}
      />
      {old && (
        <button
          type="button"
          className="iconBtn small"
          aria-label={t('tasks.unlinkText')}
          data-tip={t('tasks.unlinkText')}
          onClick={() => finish('')}
        >
          <Unlink />
        </button>
      )}
      <button
        type="submit"
        disabled={!web(url.trim())}
        aria-label={t('tasks.applyLink')}
        data-tip={t('tasks.applyLink')}
        className="iconBtn small"
      >
        <Check />
      </button>
    </form>,
    above(),
  )
}
