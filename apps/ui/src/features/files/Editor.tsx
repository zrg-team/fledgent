import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  LanguageDescription,
  syntaxHighlighting,
} from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, type Text } from '@codemirror/state'
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { fileOf } from '../preview/model'

const colors = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword, tags.meta], color: 'var(--term-violet)' },
  { tag: [tags.string, tags.regexp, tags.attributeValue], color: 'var(--accent)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--term-sand)' },
  {
    tag: [tags.typeName, tags.className, tags.tagName, tags.function(tags.variableName)],
    color: 'var(--term-blue)',
  },
  { tag: [tags.propertyName, tags.attributeName, tags.heading], color: 'var(--caution)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: tags.invalid, color: 'var(--danger)' },
])
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--body)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { font: '13px/22px var(--mono)', letterSpacing: '0', overflow: 'auto' },
  '.cm-content': { padding: '10px 0 40px', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 14px' },
  '.cm-gutters': { color: 'var(--placeholder)', background: 'var(--inset)', borderColor: 'var(--hair)' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '44px', padding: '0 10px' },
  '.cm-foldGutter': { width: '16px', color: 'var(--muted)' },
  '.cm-activeLineGutter, .cm-activeLine': { background: 'var(--hov)' },
  '.cm-activeLineGutter': { color: 'var(--accent)' },
  '.cm-searchMatch, .cm-matchingBracket, .cm-foldPlaceholder': {
    background: 'var(--mark)',
    color: 'var(--on-mark)',
  },
  '.cm-searchMatch.cm-searchMatch-selected': { background: 'var(--accent)', color: 'var(--on-accent)' },
  '.cm-panels': { color: 'var(--body)', background: 'var(--surface)', borderColor: 'var(--hair)' },
  '.cm-panel': { padding: '6px 12px' },
  '.cm-panel label': { display: 'inline-flex', flexDirection: 'row', alignItems: 'center' },
  '.cm-panel input[type=text]': { width: '12em', height: '26px', padding: '0 6px' },
  '.cm-panel button, .cm-panel input': {
    border: '1px solid var(--hair2)',
    borderRadius: '5px',
    color: 'var(--body)',
    background: 'var(--rest)',
    font: 'inherit',
  },
  '.cm-panel input[type=checkbox]': { verticalAlign: 'middle' },
})

const mode = new Compartment(),
  wrapping = new Compartment(),
  language = new Compartment()
const access = (edit: boolean) => [
  EditorState.readOnly.of(!edit),
  EditorView.editable.of(edit),
  EditorView.contentAttributes.of(edit ? {} : { tabindex: '0' }),
]
const wrapLines = (on: boolean) => (on ? EditorView.lineWrapping : [])

type Props = {
  path: string
  text: string
  draft?: Text
  edit: boolean
  wrap: boolean
  find: number
  line?: number
  change: (doc: Text, separator: string) => void
  save: () => void
}

/** CodeMirror owns the document and its viewport. Typing never copies the document to React. */
export function Editor(props: Props) {
  const { t } = useI18n()
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [position, show] = useState({ line: 1, column: 1, count: 1 })
  useLayoutEffect(() => {
    const { path, text, draft, edit, wrap } = latest.current
    const separator = text.match(/\r\n?|\n/)?.[0] ?? '\n'
    const lang = LanguageDescription.matchFilename(languages, fileOf(path))
    const syntax = lang && text.length <= 512_000 && !hasLongLine(text)
    const positionOf = (state: EditorState) => {
      const head = state.selection.main.head
      const row = state.doc.lineAt(head)
      show({ line: row.number, column: head - row.from + 1, count: state.doc.lines })
    }
    const editor = new EditorView({
      parent: parent.current!,
      doc: draft ?? text,
      extensions: [
        theme,
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        history(),
        search({ top: true }),
        EditorState.tabSize.of(2),
        EditorState.lineSeparator.of(separator),
        EditorState.phrases.of({
          Find: t('preview.find'),
          Replace: t('preview.replace'),
          replace: t('preview.replace'),
          'replace all': t('preview.replaceAll'),
          next: t('preview.next'),
          previous: t('preview.previous'),
          'match case': t('preview.matchCase'),
          regexp: t('preview.regexp'),
          'by word': t('preview.word'),
          all: t('preview.all'),
          close: t('common.close'),
          'Go to line': t('preview.goToLine'),
          go: t('preview.go'),
        }),
        EditorView.contentAttributes.of({ 'aria-label': path }),
        mode.of(access(edit)),
        wrapping.of(wrapLines(wrap)),
        language.of([]),
        syntax ? [syntaxHighlighting(colors), foldGutter(), bracketMatching()] : [],
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              latest.current.save()
              return true
            },
          },
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) latest.current.change(update.state.doc, separator)
          if (update.docChanged || update.selectionSet) positionOf(update.state)
        }),
      ],
    })
    view.current = editor
    positionOf(editor.state)
    if (syntax)
      void lang
        .load()
        .then((support) => {
          if (view.current === editor) editor.dispatch({ effects: language.reconfigure(support) })
        })
        .catch(() => {}) // Plain text stays usable if a language bundle is unavailable.
    return () => {
      view.current = null
      editor.destroy()
    }
  }, [t])
  useLayoutEffect(() => {
    const editor = view.current!
    editor.dispatch({ effects: mode.reconfigure(access(props.edit)) })
    if (props.edit) editor.focus()
  }, [props.edit])
  useLayoutEffect(() => {
    view.current!.dispatch({ effects: wrapping.reconfigure(wrapLines(props.wrap)) })
  }, [props.wrap])
  useLayoutEffect(() => {
    if (props.find) openSearchPanel(view.current!)
  }, [props.find])
  useLayoutEffect(() => {
    const editor = view.current!
    if (!props.line || props.line > editor.state.doc.lines) return
    const at = editor.state.doc.line(props.line).from
    editor.dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: 'center' }),
    })
  }, [props.line])
  return (
    <>
      <div className="fileEditor" ref={parent} />
      <footer className="fileStatus">
        <span>{t('common.lines', { count: position.count })}</span>
        <span>{t('preview.position', position)}</span>
      </footer>
    </>
  )
}

function hasLongLine(text: string) {
  for (let from = 0; from < text.length; ) {
    const end = text.indexOf('\n', from)
    if (end < 0) return text.length - from >= 16_384
    if (end - from >= 16_384) return true
    from = end + 1
  }
  return false
}
