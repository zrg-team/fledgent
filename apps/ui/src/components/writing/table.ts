import type { MarkdownSerializerState, ParseSpec } from 'prosemirror-markdown'
import type { Node, NodeSpec, ResolvedPos } from 'prosemirror-model'
import { TextSelection, type Command } from 'prosemirror-state'

/** A table as Markdown has it: one line for each row, and the first row is its head. */
export const tableNodes: Record<string, NodeSpec> = {
  table: {
    content: 'table_row+',
    group: 'block',
    isolating: true,
    parseDOM: [{ tag: 'table' }],
    toDOM: () => ['div', { class: 'ftTable' }, ['table', ['tbody', 0]]],
  },
  table_row: { content: 'table_cell+', parseDOM: [{ tag: 'tr' }], toDOM: () => ['tr', 0] },
  table_cell: {
    content: '(text | image | mention)*',
    isolating: true,
    attrs: { head: { default: false }, align: { default: null } },
    parseDOM: ['th', 'td'].map((tag) => ({
      tag,
      getAttrs: (el: HTMLElement) => ({ head: tag === 'th', align: el.style.textAlign || null }),
    })),
    toDOM: ({ attrs: { head, align } }) => [
      head ? 'th' : 'td',
      align ? { style: 'text-align:' + align } : {},
      0,
    ],
  },
}

const cell = (head: boolean): ParseSpec => ({
  block: 'table_cell',
  getAttrs: (tok) => ({
    head,
    align: /text-align:(\w+)/.exec(String(tok.attrGet('style')))?.[1] ?? null,
  }),
})
export const tableTokens: Record<string, ParseSpec> = {
  table: { block: 'table' },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: 'table_row' },
  th: cell(true),
  td: cell(false),
}

const lines: Record<string, string> = { left: ':---', center: ':---:', right: '---:' }
export function tableMarkdown(state: MarkdownSerializerState, table: Node) {
  const whole = state as unknown as { out: string }
  const columns = Math.max(...table.children.map((row) => row.childCount))
  table.forEach((row, _, i) => {
    state.ensureNewLine()
    state.write('|')
    for (let j = 0; j < columns; j++) {
      state.write(' ')
      const from = whole.out.length
      const content = row.maybeChild(j)
      if (content) state.renderInline(content, false)
      whole.out = whole.out.slice(0, from) + whole.out.slice(from).replaceAll('|', '\\|')
      state.write(' |')
    }
    if (i) return
    state.ensureNewLine()
    state.write('|')
    for (let j = 0; j < columns; j++)
      state.write(' ' + (lines[row.maybeChild(j)?.attrs.align] ?? '---') + ' |')
  })
  state.closeBlock(table)
}

/** How deep the row of this place is. */
function rowDepth($pos: ResolvedPos) {
  for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === 'table_row') return d
  return 0
}
export const inTable = ($pos: ResolvedPos) => rowDepth($pos) > 0

/** Goes to another cell. Past the last one there is a new row, as in a spreadsheet. */
function move(columns: number, rows: number): Command {
  return (state, dispatch) => {
    const { $from } = state.selection
    const depth = rowDepth($from)
    if (!depth) return false
    const table = $from.node(depth - 1),
      row = $from.node(depth),
      width = table.firstChild!.childCount
    let at = $from.index(depth) + columns,
      line = $from.index(depth - 1) + rows
    if (at < 0 || at >= row.childCount) {
      line += Math.sign(columns)
      at = columns < 0 ? width - 1 : 0
    }
    if (line < 0) return true
    const tr = state.tr
    const start = $from.start(depth - 1)
    if (line >= table.childCount) {
      const { table_row, table_cell } = state.schema.nodes
      const cells = table.firstChild!.children.map(({ attrs }) =>
        table_cell.create({ ...attrs, head: false }),
      )
      // An empty row at the end was one too many, so the text goes on below the table.
      if (rows && table.childCount > 2 && !row.textContent) {
        const from = $from.before(depth)
        tr.delete(from, $from.after(depth))
        const below = tr.mapping.map($from.after(depth - 1))
        if (tr.doc.resolve(below).nodeAfter?.type.name !== 'paragraph')
          tr.insert(below, state.schema.nodes.paragraph.create())
        dispatch?.(tr.setSelection(TextSelection.create(tr.doc, below + 1)).scrollIntoView())
        return true
      }
      tr.insert($from.end(depth - 1), table_row.create(null, cells))
    }
    const now = tr.doc.resolve(start).parent
    let pos = start
    for (let i = 0; i < line; i++) pos += now.child(i).nodeSize
    const target = now.child(line)
    at = Math.min(at, target.childCount - 1)
    pos++
    for (let i = 0; i < at; i++) pos += target.child(i).nodeSize
    const end = pos + 1 + target.child(at).content.size
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView())
    return true
  }
}
export const nextCell = move(1, 0)
export const lastCell = move(-1, 0)
export const cellBelow = move(0, 1)

/** Backspace in a table without any text takes it away. */
export const removeEmpty: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const depth = rowDepth($from)
  if (!depth || !empty || $from.node(depth - 1).textContent) return false
  const from = $from.before(depth - 1)
  const tr = state.tr.replaceWith(from, $from.after(depth - 1), state.schema.nodes.paragraph.create())
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, from + 1)))
  return true
}
