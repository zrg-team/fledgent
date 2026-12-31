import { baseKeymap, chainCommands, exitCode, lift } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import type { Attrs, MarkType, NodeType } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { EditorState, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { markdownOf, readLine, readMarkdown, schema } from './markdown'
import { heading, itemOf, ownLines, toggle, wrap } from './styles'
import { cellBelow, lastCell, nextCell, removeEmpty } from './table'

const { nodes, marks } = schema
const item = nodes.list_item

// ---------- Marks around text ----------

/** The groups are what stands before, the opening mark, the text and the closing mark. */
function around(pattern: RegExp, ...types: MarkType[]) {
  return new InputRule(
    pattern,
    (state, match, start, end, typed) => {
      const [, before, opening, text, closing, href] = match
      if (types.includes(marks.code) && text.includes('\ufffc')) return null
      const from = start + before.length,
        // The last character is not in the document yet.
        to = end - (closing.length - typed.length)
      const tr = state.tr.delete(to, end)
      // Styles and mentions in the text stay.
      for (const type of types)
        tr.addMark(from + opening.length, to, type.create(href ? { href } : null))
      tr.delete(from, from + opening.length)
      for (const type of types) tr.removeStoredMark(type)
      return tr
    },
    { inCodeMark: false },
  )
}
// Markdown has no style when a space follows the opening mark or stands before the closing one.
const words = (not: string) => `([^${not}\\s](?:[^${not}\\n]*[^${not}\\s])?)`
const star = words('*'),
  line = words('_')
const inline = [
  around(new RegExp(`(^|[^*])(\\*\\*\\*)${star}(\\*\\*\\*)$`), marks.strong, marks.em),
  around(new RegExp(`(^|[^*])(\\*\\*)${star}(\\*\\*)$`), marks.strong),
  around(new RegExp(`(^|[\\s(])(__)${line}(__)$`), marks.strong),
  around(new RegExp(`(^|[^*])(\\*)${star}(\\*)$`), marks.em),
  around(new RegExp(`(^|[\\s(])(_)${line}(_)$`), marks.em),
  around(new RegExp(`(^|[^~])(~~)${words('~')}(~~)$`), marks.strike),
  around(/(^|[^`])(`)([^`\n]+)(`)$/, marks.code),
  around(/(^|[^!])(\[)([^\]\n]+)(\]\((https?:\/\/[^\s]+)\))$/, marks.link),
]

// ---------- Marks at the start of a line ----------

/** A line begins with the block, or after a line break in it. */
function startsLine(state: EditorState, at: number) {
  const $at = state.doc.resolve(at)
  const { type } = $at.parent
  return (
    (type === nodes.paragraph || type === nodes.heading) &&
    (!$at.parentOffset || $at.nodeBefore?.type === nodes.hard_break)
  )
}
function opening(
  mark: string,
  apply: (tr: Transaction, match: RegExpMatchArray, at: number) => boolean | void,
) {
  return new InputRule(new RegExp('(^|\\ufffc)\\s{0,3}' + mark + '\\s$'), (state, match, start, end) => {
    const at = start + match[1].length
    if (!startsLine(state, at)) return null
    const tr = state.tr.delete(at, end)
    const { from } = ownLines(tr, at, at)
    return apply(tr, match, from) === false ? null : tr
  })
}
/** The same mark again in a list only says that this is an item. After a line break it is the next one. */
function enlist(
  tr: Transaction,
  at: number,
  type: NodeType,
  attrs: Attrs,
  checked: boolean | null = null,
) {
  const $at = tr.doc.resolve(at)
  if ($at.parent.type !== nodes.paragraph) return false
  const old = itemOf($at)
  if (old?.list.type === type && old.depth === $at.depth - 1) {
    if ($at.index(old.depth)) tr.split($at.before(), 1, [{ type: item, attrs: { checked } }])
    else if (checked !== null) tr.setNodeAttribute($at.before(old.depth), 'checked', checked)
    return true
  }
  if (!wrap(tr, at, at, type, { tight: true, ...attrs })) return false
  if (checked !== null) {
    const { $from } = tr.selection
    tr.setNodeAttribute($from.before(itemOf($from)!.depth), 'checked', checked)
  }
  return true
}
const blocks = [
  opening('(#{1,6})', (tr, [, , { length: level }], at) => {
    tr.setBlockType(at, at, nodes.heading, { level })
  }),
  opening('[-+*]', (tr, _, at) => enlist(tr, at, nodes.bullet_list, {})),
  opening('(\\d{1,9})[.)]', (tr, [, , order], at) =>
    enlist(tr, at, nodes.ordered_list, { order: Number(order) }),
  ),
  opening('\\[([ xX]?)\\]', (tr, [, , box], at) => {
    const old = itemOf(tr.doc.resolve(at))
    return enlist(tr, at, old?.list.type ?? nodes.bullet_list, {}, !!box.trim())
  }),
  opening('>', (tr, _, at) => wrap(tr, at, at, nodes.blockquote)),
  opening('```([\\w-]*)', (tr, [, , params], at) => {
    tr.setBlockType(at, at, nodes.code_block, { params })
  }),
]

// ---------- Lines that Enter completes ----------

/** The text of the line before the cursor, when the cursor is at its end. */
function typedLine({ selection, doc }: EditorState) {
  const { empty, $from } = selection
  if (!empty || $from.parent.type !== nodes.paragraph || $from.nodeAfter?.isText) return
  if ($from.nodeAfter && $from.nodeAfter.type !== nodes.hard_break) return
  const text = doc.textBetween($from.start(), $from.pos, '\n', (n) =>
    n.type === nodes.hard_break ? '\n' : '\ufffc',
  )
  const own = text.slice(text.lastIndexOf('\n') + 1)
  return { text: own, from: $from.pos - own.length, to: $from.pos }
}
// An opening fence is the natural way to start a code sample.
const fence: Command = (state, dispatch) => {
  const row = typedLine(state)
  const match = row && /^```([\w-]*)$/.exec(row.text)
  if (!row || !match) return false
  const tr = state.tr.delete(row.from, row.to)
  const { from } = ownLines(tr, row.from, row.from)
  dispatch?.(tr.setBlockType(from, from, nodes.code_block, { params: match[1] }))
  return true
}
const rule: Command = (state, dispatch) => {
  const row = typedLine(state)
  if (!row || !/^(-{3,}|\*{3,}|_{3,})$/.test(row.text)) return false
  const tr = state.tr.delete(row.from, row.to)
  const { from } = ownLines(tr, row.from, row.from)
  // The empty line stays below the rule, for the text that follows.
  tr.insert(tr.doc.resolve(from).before(), nodes.horizontal_rule.create())
  dispatch?.(tr.scrollIntoView())
  return true
}
/** A line such as `| --- | --- |` turns the one above it into the head of a table. */
const table: Command = (state, dispatch) => {
  const row = typedLine(state)
  if (!row || !row.text.includes('|') || !/^[\s|:-]*-[\s|:-]*$/.test(row.text)) return false
  const { tr } = state
  let { from } = row
  const above = tr.doc.resolve(from)
  if (above.nodeBefore) ({ from } = ownLines(tr, from, row.to))
  const $line = tr.doc.resolve(from)
  const head = tr.doc.resolve($line.before()).nodeBefore
  if (head?.type !== nodes.paragraph) return false
  const start = $line.before() - head.nodeSize
  const only = ownLines(tr, start + head.nodeSize - 1, start + head.nodeSize - 1)
  const $head = tr.doc.resolve(only.from)
  const text = markdownOf(nodes.doc.create(null, $head.parent))
  const made = readMarkdown(text + '\n' + row.text + '\n|').firstChild
  if (made?.type !== nodes.table) return false
  const at = $head.before()
  const $below = tr.doc.resolve($head.after())
  tr.replaceWith(at, $below.pos + $below.nodeAfter!.nodeSize, made)
  // The cursor goes to the first cell below the head.
  const cell = at + 1 + made.firstChild!.nodeSize + 2
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, cell)).scrollIntoView())
  return true
}

// ---------- Keys ----------

const lineBreak: Command = (state, dispatch) => {
  const { $from } = state.selection
  if (!$from.parent.canReplaceWith($from.index(), $from.index(), nodes.hard_break)) return false
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView())
  return true
}
/** The next item has a box too, but nothing in it is done yet. */
const splitItem: Command = (state, dispatch) => {
  const { $from } = state.selection
  const open = $from.depth > 1 && $from.node(-1).attrs.checked != null && $from.parentOffset > 0
  return splitListItem(item, open ? { checked: false } : undefined)(state, dispatch)
}
const plain: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  if (!empty || $from.parentOffset || $from.parent.type !== nodes.heading) return false
  dispatch?.(state.tr.setBlockType($from.pos, $from.pos, nodes.paragraph))
  return true
}
const unbox: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  const old = itemOf($from)
  if (!empty || $from.parentOffset || !old || old.depth !== $from.depth - 1 || $from.index(old.depth))
    return false
  if (old.item.attrs.checked === null) return false
  dispatch?.(state.tr.setNodeAttribute($from.before(old.depth), 'checked', null))
  return true
}

const wordKeys = {
  'Mod-b': toggle('strong'),
  'Mod-i': toggle('em'),
  'Mod-e': toggle('code'),
  'Mod-Shift-s': toggle('strike'),
  'Mod-z': undo,
  'Mod-Shift-z': redo,
  'Mod-y': redo,
}
const lineKeys = {
  'Mod-Alt-0': heading(0),
  'Mod-Alt-1': toggle('h1'),
  'Mod-Alt-2': toggle('h2'),
  'Mod-Alt-3': toggle('h3'),
  'Mod-Shift-7': toggle('numbers'),
  'Mod-Shift-8': toggle('bullets'),
  'Mod-Shift-9': toggle('boxes'),
  'Mod-Shift-.': toggle('quote'),
  'Shift-Enter': chainCommands(exitCode, lineBreak, cellBelow),
  Enter: chainCommands(fence, rule, table, cellBelow, splitItem),
  Backspace: chainCommands(undoInputRule, removeEmpty, plain, unbox),
  Tab: chainCommands(nextCell, sinkListItem(item)),
  'Shift-Tab': chainCommands(lastCell, liftListItem(item), lift),
}
const nothing: Command = () => true
const oneLine = {
  Enter: nothing,
  'Shift-Enter': nothing,
  'Mod-Enter': nothing,
  Backspace: undoInputRule,
}
/** A single line has the styles of words, but nothing that begins or needs another line. */
export const editorState = (value: string, line = false) =>
  EditorState.create({
    doc: line ? readLine(value) : readMarkdown(value),
    plugins: [
      history(),
      inputRules({ rules: line ? inline : [...blocks, ...inline] }),
      keymap({ ...wordKeys, ...(line ? oneLine : lineKeys) }),
      keymap(baseKeymap),
    ],
  })
