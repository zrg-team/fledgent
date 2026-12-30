import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { above } from '../../lib/above'
import { EditorView } from 'prosemirror-view'
import { TextSelection } from 'prosemirror-state'
import { Check, Link2, Unlink } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { anchored, follow, Mentions, trigger, type Trigger } from './Mentions'
import { descriptionMarkdown, editorState, pasteMarkdown, web } from './richText'
import type { Work } from './work'

// A caret inside a link edits that link. A selection creates a new one.
function selectLink(view: EditorView) {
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
function setLink(view: EditorView, url: string) {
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
function LinkEntry({ view, close }: { view: EditorView; close: () => void }) {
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
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close()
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
          onClick={() => finish('')}
        >
          <Unlink />
        </button>
      )}
      <button
        type="submit"
        disabled={!web(url.trim())}
        aria-label={t('tasks.applyLink')}
        className="iconBtn small"
      >
        <Check />
      </button>
    </form>,
    above(),
  )
}

type Props = {
  w: Work
  name: string
  value: string
  change: (value: string, group: object) => void
  pick?: (name: string) => void
  editor: RefObject<EditorView | null>
}

/** Only the file value crosses the React boundary. The view keeps the caret,
 * composition, selection and undo history as the rest of the task changes. */
export function Description(props: Props) {
  const { t } = useI18n()
  const { editor, value } = props
  const current = useRef(props)
  current.current = props
  const host = useRef<HTMLDivElement>(null)
  const original = useRef({ text: value })
  const rendered = useRef(value)
  const [at, menu] = useState<Trigger>()
  const [link, linking] = useState(false)
  const [missing, unavailable] = useState(false)
  const keys = useRef<((e: KeyboardEvent) => boolean) | undefined>(undefined)
  const label = t('tasks.taskDescription')
  const placeholder = t('tasks.addADescription')

  useLayoutEffect(() => {
    const view = new EditorView(host.current!, {
      state: editorState(current.current.value),
      attributes: (state) => ({
        role: 'textbox',
        'aria-label': label,
        'aria-multiline': 'true',
        'aria-autocomplete': 'list',
        spellcheck: 'true',
        'data-empty': String(
          state.doc.childCount === 1 &&
            state.doc.firstChild?.type.name === 'paragraph' &&
            !state.doc.firstChild.content.size,
        ),
      }),
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction)
        view.updateState(next)
        if (transaction.docChanged) {
          rendered.current = descriptionMarkdown(next)
          current.current.change(rendered.current, original.current)
          unavailable(false)
        }
        if (transaction.docChanged || transaction.selectionSet)
          menu(view.hasFocus() && !view.composing ? trigger(view) : undefined)
      },
      handleDOMEvents: {
        focus() {
          original.current = { text: current.current.value }
          return false
        },
        blur() {
          menu(undefined)
          return false
        },
        compositionend() {
          requestAnimationFrame(() => {
            if (!view.isDestroyed && view.hasFocus()) menu(trigger(view))
          })
          return false
        },
      },
      handleKeyDown(v, e) {
        if (e.isComposing || v.composing) return false
        if (keys.current?.(e)) {
          e.stopPropagation()
          return true
        }
        if (e.key === 'Escape') {
          e.stopPropagation()
          rendered.current = original.current.text
          v.updateState(editorState(rendered.current))
          current.current.change(rendered.current, original.current)
          v.dom.blur()
          return true
        }
        if (e.metaKey || e.ctrlKey) {
          const key = e.key.toLowerCase()
          if (['b', 'i', 'e', 'k', 'z', 'y', 's'].includes(key)) e.stopPropagation()
          if (key === 'k') {
            if (!v.state.selection.$from.parent.type.spec.code) {
              selectLink(v)
              linking(true)
            }
            return true
          }
        }
        return false
      },
      handlePaste(v, e) {
        const text = e.clipboardData?.getData('text/plain')
        if (!text || v.state.selection.$from.parent.type.spec.code) return false
        if (web(text.trim())) setLink(v, text.trim())
        else if (!e.clipboardData?.getData('text/html'))
          v.dispatch(v.state.tr.replaceSelection(pasteMarkdown(text)).scrollIntoView())
        else return false
        return true
      },
      handleClickOn(_v, _pos, node, _start, event) {
        if (node.type.name !== 'mention' || !current.current.pick) return false
        event.preventDefault()
        const { w, pick } = current.current
        unavailable(follow(w, node.attrs.kind, node.attrs.id, pick) === false)
        return true
      },
    })
    editor.current = view
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [editor, label])

  useLayoutEffect(() => {
    const v = editor.current
    if (v && value !== rendered.current) {
      rendered.current = value
      v.updateState(editorState(value))
      menu(undefined)
    }
  }, [value, editor])

  return (
    <div className="ftWriting">
      <div
        className="ftDescription"
        ref={host}
        data-placeholder={placeholder}
        onClick={(e) => {
          if (e.target === host.current) editor.current?.focus()
        }}
      />
      {missing && <small role="status">{t('tasks.mentionGone')}</small>}
      {editor.current && at && (
        <Mentions
          view={editor.current}
          w={props.w}
          current={props.name}
          at={at}
          keys={keys}
          dismiss={() => menu(undefined)}
        />
      )}
      {editor.current && link && <LinkEntry view={editor.current} close={() => linking(false)} />}
    </div>
  )
}
