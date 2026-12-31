import { toggleMark } from 'prosemirror-commands'
import type { Attrs, NodeType, ResolvedPos } from 'prosemirror-model'
import { liftListItem, wrapRangeInList } from 'prosemirror-schema-list'
import {
  NodeSelection,
  TextSelection,
  type Command,
  type EditorState,
  type Selection,
  type Transaction,
} from 'prosemirror-state'
import { canJoin, findWrapping, liftTarget } from 'prosemirror-transform'
import { schema } from './markdown'
import { inTable } from './table'

const { nodes, marks } = schema

/**
 * Puts the lines from one place to another into blocks of their own, so that a style meets only them. A
 * line can also begin after a line break. With `each`, every one of them gets a block.
 */
export function ownLines(tr: Transaction, from: number, to: number, each = false) {
  const breaks: number[] = []
  let first = -1,
    last = -1
  tr.doc.nodesBetween(tr.doc.resolve(from).start(), tr.doc.resolve(to).end(), (node, pos) => {
    if (node.type !== nodes.hard_break) return
    if (pos < from) first = pos
    else if (pos < to) breaks.push(pos)
    else if (last < 0) last = pos
  })
  // From the end, so that the places before stay as they are.
  for (const pos of [last, ...(each ? breaks.reverse() : []), first]) {
    if (pos < 0) continue
    const { length } = tr.mapping.maps
    tr.delete(pos, pos + 1).split(pos)
    for (const map of tr.mapping.maps.slice(length)) {
      from = map.map(from, pos === first ? 1 : -1)
      to = map.map(to, pos === first ? 1 : -1)
    }
  }
  tr.setSelection(TextSelection.create(tr.doc, from, to))
  return { from, to }
}

/** The list item of a place, and how deep it is. */
export function itemOf($pos: ResolvedPos) {
  for (let depth = $pos.depth; depth > 1; depth--)
    if ($pos.node(depth).type === nodes.list_item)
      return { depth, item: $pos.node(depth), list: $pos.node(depth - 1) }
  return undefined
}
/** Two lists of one kind in a row are the same list in Markdown. */
export function joinLists(tr: Transaction, pos: number) {
  const { nodeBefore, nodeAfter } = tr.doc.resolve(pos)
  if (nodeBefore && nodeBefore.type === nodeAfter?.type && canJoin(tr.doc, pos)) tr.join(pos)
}
/** Everything that is selected, from its first text to its last. */
function textOf({ $from, $to, from, to }: Selection) {
  if ($from.parent.isTextblock && $to.parent.isTextblock) return { from, to }
  const range = TextSelection.between($from, $to)
  return { from: range.from, to: range.to }
}

const levels = { h1: 1, h2: 2, h3: 3 } as const
const lists = {
  bullets: nodes.bullet_list,
  numbers: nodes.ordered_list,
  boxes: nodes.bullet_list,
} as const
const texts = { strong: marks.strong, em: marks.em, strike: marks.strike, code: marks.code } as const
export type Style = keyof typeof levels | keyof typeof lists | keyof typeof texts | 'quote'

/** The styles of the selected text. A style of whole lines counts when all of them have it. */
export function stylesOf(state: EditorState): Set<Style> {
  const { from, to } = textOf(state.selection)
  const { doc } = state
  const found = new Set<Style>()
  for (const [style, mark] of Object.entries(texts))
    if (doc.rangeHasMark(from, to, mark)) found.add(style as Style)
  const blocks: (Style | undefined)[] = [],
    around: Set<Style>[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true
    const $in = doc.resolve(pos + 1)
    const { item, list } = itemOf($in) ?? {}
    const own = new Set<Style>()
    if (item && list)
      own.add(
        item.attrs.checked !== null ? 'boxes' : list.type === nodes.ordered_list ? 'numbers' : 'bullets',
      )
    for (let d = $in.depth; d > 0; d--) if ($in.node(d).type === nodes.blockquote) own.add('quote')
    around.push(own)
    blocks.push(node.type === nodes.heading ? (('h' + node.attrs.level) as Style) : undefined)
    return false
  })
  const [block] = blocks
  if (block && blocks.every((x) => x === block)) found.add(block)
  for (const style of around[0] ?? []) if (around.every((x) => x.has(style))) found.add(style)
  return found
}

/** Whether the selected lines can become a heading or a list. A cell of a table cannot. */
export function hasLines(state: EditorState) {
  const { $from, $to } = state.selection
  return !inTable($from) && !inTable($to)
}
/** Whether there is text to give a style to. */
export function hasText({ selection, doc }: EditorState) {
  if (selection.empty || selection instanceof NodeSelection) return false
  const { from, to } = selection
  return !selection.$from.parent.type.spec.code && !!doc.textBetween(from, to, ' ', ' ').trim()
}

export const heading =
  (level: 0 | 1 | 2 | 3): Command =>
  (state, dispatch) => {
    if (!hasLines(state)) return false
    const on = !level || stylesOf(state).has(('h' + level) as Style)
    const { tr, selection } = state
    const text = textOf(selection)
    const { from, to } = ownLines(tr, text.from, text.to, true)
    tr.setBlockType(from, to, on ? nodes.paragraph : nodes.heading, on ? null : { level })
    dispatch?.(tr.scrollIntoView())
    return true
  }

function setItems(tr: Transaction, from: number, to: number, checked: boolean | null) {
  tr.doc.nodesBetween(from, to, (node, pos) => {
    // Only the innermost items. The ones around them hold the selection but are not selected.
    if (node.type !== nodes.list_item || (pos < from && pos + 1 + node.firstChild!.nodeSize < from))
      return
    if ((node.attrs.checked === null) !== (checked === null))
      tr.setNodeAttribute(pos, 'checked', checked)
  })
}
const list =
  (style: keyof typeof lists): Command =>
  (state, dispatch) => {
    if (!hasLines(state)) return false
    if (stylesOf(state).has(style)) return liftListItem(nodes.list_item)(state, dispatch)
    const type = lists[style],
      checked = style === 'boxes' ? false : null
    const { tr, selection } = state
    let { from, to } = textOf(selection)
    const old = itemOf(tr.doc.resolve(from))
    // Another kind of list keeps its items. A mixed selection becomes a new list around everything.
    if (old && tr.doc.resolve(to).start(old.depth - 1) === tr.doc.resolve(from).start(old.depth - 1)) {
      const at = tr.doc.resolve(from).before(old.depth - 1)
      if (old.list.type !== type) tr.setNodeMarkup(at, type, { tight: old.list.attrs.tight })
      setItems(tr, from, to, checked)
    } else {
      ;({ from, to } = ownLines(tr, from, to, true))
      const range = tr.doc.resolve(from).blockRange(tr.doc.resolve(to))
      if (!range || !wrapRangeInList(tr, range, type, { tight: true })) return false
      setItems(tr, tr.selection.from, tr.selection.to, checked)
      const $list = tr.selection.$from
      const { depth } = itemOf($list)!
      const at = $list.before(depth - 1)
      joinLists(tr, $list.after(depth - 1))
      joinLists(tr, at)
    }
    dispatch?.(tr.scrollIntoView())
    return true
  }

const quote: Command = (state, dispatch) => {
  if (!hasLines(state)) return false
  const { tr, selection } = state
  const text = textOf(selection)
  if (stylesOf(state).has('quote')) {
    const range = tr.doc
      .resolve(text.from)
      .blockRange(tr.doc.resolve(text.to), (node) => node.type === nodes.blockquote)
    const target = range && liftTarget(range)
    if (!range || target == null) return false
    tr.lift(range, target)
  } else {
    const { from, to } = ownLines(tr, text.from, text.to)
    if (!wrap(tr, from, to, nodes.blockquote)) return false
  }
  dispatch?.(tr.scrollIntoView())
  return true
}
/** Puts the blocks between two places into another one. */
export function wrap(tr: Transaction, from: number, to: number, type: NodeType, attrs?: Attrs) {
  const range = tr.doc.resolve(from).blockRange(tr.doc.resolve(to))
  const around = range && findWrapping(range, type, attrs)
  if (!range || !around) return false
  tr.wrap(range, around)
  joinLists(tr, range.start)
  return true
}

/** Turns a style on, or off again. */
export function toggle(style: Style): Command {
  if (style in texts) return toggleMark(texts[style as keyof typeof texts])
  if (style in levels) return heading(levels[style as keyof typeof levels])
  return style === 'quote' ? quote : list(style as keyof typeof lists)
}
