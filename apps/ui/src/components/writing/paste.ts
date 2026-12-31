import { Slice } from 'prosemirror-model'
import type { EditorView } from 'prosemirror-view'
import { readLine, readMarkdown, web } from './markdown'
import { inTable } from './table'

/** Formatted text brings its own headings, lists and styles. The colors of a code editor are none. */
const formatted =
  /data-pm-slice|<(?:h[1-6]|[uo]l|li|table|blockquote|strong|em|[abi]|code|pre|s|del)[\s>]/i

/** Text without a format is read as Markdown. */
export function paste(
  view: EditorView,
  data: DataTransfer | null,
  link: (url: string) => void,
  line: boolean,
) {
  const text = data?.getData('text/plain')
  const { state } = view
  if (!text || state.selection.$from.parent.type.spec.code) return false
  if (web(text.trim())) link(text.trim())
  else if (line)
    view.dispatch(
      state.tr.replaceSelection(new Slice(readLine(text).firstChild!.content, 0, 0)).scrollIntoView(),
    )
  else if (formatted.test(data!.getData('text/html'))) return false
  else if (inTable(state.selection.$from))
    view.dispatch(state.tr.insertText(text.trim().replace(/\s*\n\s*/g, ' ')).scrollIntoView())
  else
    view.dispatch(state.tr.replaceSelection(Slice.maxOpen(readMarkdown(text).content)).scrollIntoView())
  return true
}
