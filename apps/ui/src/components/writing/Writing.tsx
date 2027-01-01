import type { Node } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { pastedFiles } from '../../lib/files'
import { boxes } from './boxes'
import { image, insertImages, type Images } from './images'
import { LinkEntry, selectLink, setLink } from './LinkEntry'
import { markdownOf } from './markdown'
import { paste } from './paste'
import { StyleBar } from './StyleBar'
import { hasText } from './styles'
import { editorState } from './typing'

export type WritingProps = {
  /** Markdown. */
  value: string
  label: string
  placeholder: string
  change: (value: string) => void
  /** A single line has the styles of words, but no headings, lists or tables. */
  line?: boolean
  disabled?: boolean
  focus?: boolean
  editor?: RefObject<EditorView | null>
  entered?: () => void
  /** Somebody went on somewhere else on the page. The styles and the entry for a link belong to the text. */
  left?: () => void
  /** The text or the caret changed. Without a view, there is no caret in the text any more. */
  moved?: (view?: EditorView) => void
  /** Keys that mean something else where the text stands. */
  keys?: (e: KeyboardEvent, view: EditorView) => boolean
  clicked?: (node: Node) => boolean
  images?: Images
  children?: ReactNode
}
const inTools = (el: unknown) => el instanceof Element && !!el.closest('.ftStyles, .ftLinkEntry')

/**
 * Text that is written where it stands, with Markdown and a bar of styles for what is selected. Only the
 * Markdown crosses the React boundary. The view keeps the caret, composition, selection and undo history
 * as the rest of the page changes.
 */
export function Writing(props: WritingProps) {
  const { t } = useI18n()
  const { value, label, line = false, disabled = false } = props
  const current = useRef(props)
  current.current = props
  const host = useRef<HTMLDivElement>(null)
  const own = useRef<EditorView | null>(null)
  const rendered = useRef(value)
  const [link, linking] = useState(false)
  // The editor while text is selected, for the styles.
  const [chosen, choose] = useState<EditorState>()
  const styling = useRef(false)
  styling.current = !!chosen && !link
  const act = useRef<() => void>(undefined)
  const names = useRef({ box: '', open: '', remove: '', gone: '' })
  names.current = {
    box: t('tasks.completeStep'),
    open: t('tasks.openImage'),
    remove: t('tasks.removeImage'),
    gone: t('tasks.imageGone'),
  }

  useLayoutEffect(() => {
    // The styles wait for the end of a selection with the mouse, so that they are not in its way.
    let selecting = false
    const offer = () =>
      choose(
        !selecting && (view.hasFocus() || inTools(document.activeElement)) && hasText(view.state)
          ? view.state
          : undefined,
      )
    const released = () => {
      if (!selecting) return
      selecting = false
      // The view reads the selection of the browser after this event.
      requestAnimationFrame(() => !view.isDestroyed && offer())
    }
    const openLink = () => {
      if (view.state.selection.$from.parent.type.spec.code) return
      selectLink(view)
      linking(true)
    }
    act.current = openLink
    function addFiles(v: EditorView, files: File[], at?: number) {
      const { images } = current.current
      if (!images || !files.length) return false
      insertImages(v, files, images, line, at)
      return true
    }
    // It joins the page when it is complete. Otherwise the browser lays out the page for each one.
    const view: EditorView = new EditorView(null, {
      state: editorState(current.current.value, line),
      editable: () => !disabled,
      attributes: (state) => ({
        role: 'textbox',
        'aria-label': label,
        'aria-multiline': String(!line),
        ...(current.current.moved && { 'aria-autocomplete': 'list' }),
        spellcheck: 'true',
        'data-empty': String(
          state.doc.childCount === 1 &&
            state.doc.firstChild?.type.name === 'paragraph' &&
            !state.doc.firstChild.content.size,
        ),
      }),
      nodeViews: {
        list_item: boxes(() => names.current.box),
        image: image(
          () => current.current.images,
          () => names.current,
        ),
      },
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction)
        // Something that is dropped into a single line can bring blocks of its own.
        if (line && (next.doc.childCount > 1 || next.doc.firstChild?.type.name !== 'paragraph')) return
        view.updateState(next)
        if (transaction.docChanged) {
          rendered.current = markdownOf(next.doc, line)
          current.current.change(rendered.current)
        }
        if (transaction.docChanged || transaction.selectionSet) {
          current.current.moved?.(view)
          offer()
        }
      },
      handleDOMEvents: {
        focus() {
          current.current.entered?.()
          return false
        },
        blur(_view, e) {
          current.current.moved?.()
          if (inTools(e.relatedTarget)) return false
          choose(undefined)
          // Somebody who only looks something up in another window goes on writing after that.
          if (document.activeElement !== view.dom) current.current.left?.()
          return false
        },
        mousedown() {
          selecting = true
          choose(undefined)
          return false
        },
        compositionend() {
          requestAnimationFrame(() => {
            if (!view.isDestroyed && view.hasFocus()) current.current.moved?.(view)
          })
          return false
        },
      },
      handleKeyDown(v, e) {
        // Enter and Escape also belong to the keyboard that somebody writes Vietnamese or Japanese with.
        if (e.isComposing || v.composing) return false
        if (styling.current && e.altKey && e.key === 'F10') {
          document.querySelector<HTMLElement>('.ftStyles button')?.focus()
          return true
        }
        // First only the styles go.
        if (e.key === 'Escape' && styling.current) {
          e.stopPropagation()
          choose(undefined)
          return true
        }
        if (current.current.keys?.(e, v)) {
          e.stopPropagation()
          return true
        }
        if (e.metaKey || e.ctrlKey) {
          const key = e.key.toLowerCase()
          if (['b', 'i', 'e', 'k', 'z', 'y', 's'].includes(key)) e.stopPropagation()
          if (key === 'k') {
            openLink()
            return true
          }
        }
        return false
      },
      handlePaste: (v, e) =>
        addFiles(v, pastedFiles(e.clipboardData)) ||
        paste(v, e.clipboardData, (url) => setLink(v, url), line),
      handleDrop: (v, e, _slice, moved) =>
        !moved &&
        addFiles(
          v,
          [...(e.dataTransfer?.files ?? [])],
          v.posAtCoords({ left: e.clientX, top: e.clientY })?.pos,
        ),
      handleClickOn(_v, _pos, node, _start, event) {
        if (!current.current.clicked?.(node)) return false
        event.preventDefault()
        return true
      },
    })
    host.current!.append(view.dom)
    const { editor, focus } = current.current
    own.current = view
    if (editor) editor.current = view
    if (focus) view.focus()
    window.addEventListener('mouseup', released)
    return () => {
      window.removeEventListener('mouseup', released)
      own.current = null
      if (editor) editor.current = null
      view.destroy()
    }
  }, [label, line, disabled])

  useLayoutEffect(() => {
    const view = own.current
    if (!view || value === rendered.current) return
    rendered.current = value
    view.updateState(editorState(value, line))
    current.current.moved?.()
    choose(undefined)
  }, [value, line])

  return (
    <div className="ftWriting">
      <div
        className="ftDescription"
        ref={host}
        data-placeholder={props.placeholder}
        onClick={(e) => {
          if (e.target === host.current) own.current?.focus()
        }}
      />
      {props.children}
      {own.current && chosen && !link && (
        <StyleBar
          view={own.current}
          state={chosen}
          line={line}
          link={() => act.current?.()}
          close={() => choose(undefined)}
          away={() => props.left?.()}
        />
      )}
      {own.current && link && (
        <LinkEntry view={own.current} close={() => linking(false)} away={() => props.left?.()} />
      )}
    </div>
  )
}
