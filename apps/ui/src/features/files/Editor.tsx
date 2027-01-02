import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import {
  defaultKeymap,
  deleteTrailingWhitespace,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
  isolateHistory,
  lineComment,
  lineUncomment,
  redo,
  selectLine,
  toggleBlockComment,
} from '@codemirror/commands'
import {
  bracketMatching,
  foldAll,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  LanguageDescription,
  syntaxHighlighting,
  toggleFold,
  unfoldAll,
} from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import {
  gotoLine,
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
  selectMatches,
} from '@codemirror/search'
import { Compartment, EditorSelection, EditorState, Text } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type Command,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { fileOf } from '../preview/model'
import type { Draft } from './edits'
import { FindBar, findPanel, type Find } from './FindBar'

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
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--sel)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--hov)' },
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
  '.cm-goto-line': { padding: '6px 12px' },
  '.cm-goto-line label': { display: 'inline-flex', flexDirection: 'row', alignItems: 'center' },
  '.cm-goto-line input': { width: '8em', height: '28px', padding: '0 6px' },
  '.cm-goto-line button, .cm-goto-line input': {
    border: '1px solid var(--hair2)',
    borderRadius: '5px',
    color: 'var(--body)',
    background: 'var(--rest)',
    font: 'inherit',
  },
})

const wrapping = new Compartment(),
  language = new Compartment()
const wrapLines = (on: boolean) => (on ? EditorView.lineWrapping : [])

const lineAbove: Command = ({ state, dispatch }) => {
  const change = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.from)
    const indent = /^[ \t]*/.exec(line.text)![0]
    return {
      changes: { from: line.from, insert: Text.of([indent, '']) },
      range: EditorSelection.cursor(line.from + indent.length),
    }
  })
  dispatch({ ...change, scrollIntoView: true, userEvent: 'input' })
  return true
}

export type EditorActions = {
  focus: () => void
  find: () => void
  replace: () => void
  go: () => void
}
type Props = {
  ref: Ref<EditorActions>
  path: string
  text: string
  draft?: Draft
  wrap: boolean
  toggleWrap: () => void
  line?: number
  change: (before: Text, doc: Text, separator: string) => void
  saveAll: () => void
}

/** CodeMirror owns the document and its viewport. Typing never copies the document to React. */
export function Editor(props: Props) {
  const { t } = useI18n()
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [panel, setPanel] = useState<Find>()
  const [replacing, toggle] = useState(false)
  function replace(view: EditorView) {
    openSearchPanel(view)
    toggle(true)
    view.dom.querySelector<HTMLInputElement>('input[name=replace]')?.select()
    return true
  }
  const info = useRef({ language: '', ending: '' })
  const [position, show] = useState({ line: 1, column: 1, count: 1 })
  useImperativeHandle(
    props.ref,
    () => ({
      focus: () => view.current!.focus(),
      find: () => openSearchPanel(view.current!),
      replace: () => replace(view.current!),
      go: () => gotoLine(view.current!),
    }),
    [],
  )
  useLayoutEffect(() => {
    const { path, text, draft, wrap } = latest.current
    const separator = draft?.separator ?? text.match(/\r\n?|\n/)?.[0] ?? '\n'
    const resume = draft?.resume
    const lang = LanguageDescription.matchFilename(languages, fileOf(path))
    info.current = {
      language: lang?.name ?? '',
      ending: separator === '\r\n' ? 'CRLF' : separator === '\r' ? 'CR' : 'LF',
    }
    const syntax = lang && text.length <= 512_000 && !hasLongLine(text)
    const positionOf = (state: EditorState) => {
      const head = state.selection.main.head
      const row = state.doc.lineAt(head)
      show({ line: row.number, column: head - row.from + 1, count: state.doc.lines })
    }
    const editor = new EditorView({
      parent: parent.current!,
      doc: draft?.doc ?? text,
      selection: resume?.selection,
      scrollTo: resume?.scroll,
      extensions: [
        theme,
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        EditorState.allowMultipleSelections.of(true),
        EditorView.clickAddsSelectionRange.of((event) => event.altKey),
        drawSelection(),
        closeBrackets(),
        highlightSelectionMatches(),
        history(),
        resume ? historyField.init(() => resume.history) : [],
        // End the undo group exactly at Save, even when the disk write is still in flight.
        EditorState.transactionExtender.of((tr) =>
          tr.docChanged &&
          (!latest.current.draft || latest.current.draft.checkpoint === tr.startState.doc)
            ? { annotations: isolateHistory.of('before') }
            : null,
        ),
        search({
          createPanel: (view) =>
            findPanel(view, (next) => {
              setPanel(next)
              if (!next) toggle(false)
            }),
        }),
        EditorState.tabSize.of(2),
        EditorState.lineSeparator.of(separator),
        EditorState.phrases.of({
          close: t('common.close'),
          'Go to line': t('preview.goToLine'),
          go: t('preview.go'),
        }),
        EditorView.contentAttributes.of({ 'aria-label': path }),
        wrapping.of(wrapLines(wrap)),
        language.of([]),
        syntax ? [syntaxHighlighting(colors), foldGutter(), bracketMatching()] : [],
        keymap.of([
          { key: 'Ctrl-g', run: gotoLine, scope: 'editor search-panel' },
          { key: 'Mod-h', mac: 'Cmd-Alt-f', run: replace, scope: 'editor search-panel' },
          { key: 'Alt-Enter', run: selectMatches, scope: 'search-panel' },
          { key: 'Mod-l', run: selectLine, preventDefault: true },
          { key: 'Mod-Shift-Enter', run: lineAbove },
          { key: 'Mod-Shift-z', run: redo },
          { key: 'Shift-Alt-a', linux: 'Ctrl-Shift-a', run: toggleBlockComment },
          { key: 'Mod-k Mod-c', run: lineComment },
          { key: 'Mod-k Mod-u', run: lineUncomment },
          { key: 'Mod-k Mod-x', run: deleteTrailingWhitespace },
          { key: 'Mod-k Mod-0', run: foldAll },
          { key: 'Mod-k Mod-j', run: unfoldAll },
          { key: 'Mod-k Mod-l', run: toggleFold },
          {
            key: 'Alt-z',
            run: () => {
              latest.current.toggleWrap()
              return true
            },
          },
          {
            key: 'Mod-k s',
            mac: 'Cmd-Alt-s',
            run: () => {
              latest.current.saveAll()
              return true
            },
          },
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged)
            latest.current.change(update.startState.doc, update.state.doc, separator)
          if (update.docChanged || update.selectionSet) positionOf(update.state)
        }),
      ],
    })
    view.current = editor
    if (
      !document.querySelector('dialog[open]') &&
      !document.activeElement?.matches('.fileSide:not([hidden]) .fileTree, .fileSide input')
    )
      editor.focus()
    positionOf(editor.state)
    if (syntax)
      void lang
        .load()
        .then((support) => {
          if (view.current === editor) editor.dispatch({ effects: language.reconfigure(support) })
        })
        .catch(() => {}) // Plain text stays usable if a language bundle is unavailable.
    return () => {
      // Retain undo and cursor position only for drafts. Never keep a view or its DOM alive.
      const current = latest.current.draft
      if (current?.doc === editor.state.doc) {
        current.resume = {
          history: editor.state.field(historyField),
          selection: editor.state.selection,
          scroll: editor.scrollSnapshot(),
        }
      }
      view.current = null
      editor.destroy()
    }
  }, [t])
  useLayoutEffect(() => {
    view.current!.dispatch({ effects: wrapping.reconfigure(wrapLines(props.wrap)) })
  }, [props.wrap])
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
      <div
        className="fileEditor"
        ref={parent}
        onKeyDown={(e) => {
          // CodeMirror handles Escape and Ctrl+K chords before the app-level navigation.
          if (e.defaultPrevented || e.key === 'Escape') e.stopPropagation()
        }}
      />
      {panel && <FindBar panel={panel} replacing={replacing} toggle={toggle} />}
      <footer className="fileStatus">
        <span>{t('common.lines', { count: position.count })}</span>
        {demo && <span className="cut">{t('preview.demoEdits')}</span>}
        <button data-tip={t('preview.goToLine')} onClick={() => gotoLine(view.current!)}>
          {t('preview.position', position)}
        </button>
        <span className="fileEncoding">{t('preview.utf8')}</span>
        <span className="fileEncoding">{info.current.ending}</span>
        {info.current.language && <span className="cut">{info.current.language}</span>}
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
