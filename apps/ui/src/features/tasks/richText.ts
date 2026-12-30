import MarkdownIt from 'markdown-it'
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
  schema as common,
} from 'prosemirror-markdown'
import { Schema, Slice, type MarkType } from 'prosemirror-model'
import {
  baseKeymap,
  chainCommands,
  exitCode,
  lift,
  setBlockType,
  toggleMark,
} from 'prosemirror-commands'
import {
  inputRules,
  InputRule,
  textblockTypeInputRule,
  undoInputRule,
  wrappingInputRule,
} from 'prosemirror-inputrules'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState, TextSelection, type Command } from 'prosemirror-state'

export const kinds = ['file', 'folder', 'session', 'memory', 'task', 'skill'] as const
export type Kind = (typeof kinds)[number]
export type Mention = { kind: Kind; id: string; label: string }
export const web = (url: string) => /^https?:\/\/[^\s]+$/i.test(url)
const target = ({ kind, id }: Mention) =>
  'fledgent:' +
  kind +
  '/' +
  id
    .split('/')
    .map((x) => encodeURIComponent(x).replaceAll('(', '%28').replaceAll(')', '%29'))
    .join('/')
function reference(link: string, label: string): Mention | undefined {
  const match = /^fledgent:([a-z]+)\/(.+)$/.exec(link)
  const kind = kinds.find((k) => k === match?.[1])
  if (!match || !kind || !label.startsWith('@')) return
  try {
    const id = decodeURIComponent(match[2])
    if (!id || /[\r\n\0]/.test(id)) return
    return { kind, id, label: label.slice(1) }
  } catch {
    return
  }
}

const schema = new Schema({
  nodes: common.spec.nodes
    .update('heading', { ...common.nodes.heading.spec, content: 'inline*' })
    // A task file is untrusted. Opening the editor must not load remote resources.
    .update('image', {
      ...common.nodes.image.spec,
      toDOM: (n) => ['span', { class: 'ftImage' }, n.attrs.alt || n.attrs.src],
    })
    .addBefore('text', 'mention', {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: { kind: {}, id: {}, label: {} },
      leafText: (n) => '@' + n.attrs.label,
      toDOM(n) {
        const m = n.attrs as Mention
        return [
          'span',
          { class: 'ftMention', 'data-kind': m.kind, 'data-ref': target(m), title: m.id },
          '@' + m.label,
        ]
      },
      parseDOM: [
        {
          tag: 'span[data-ref]',
          getAttrs: (el) => reference(el.dataset.ref!, el.textContent || '') || false,
        },
      ],
    }),
  marks: common.spec.marks
    .update('link', {
      ...common.marks.link.spec,
      toDOM: (m) =>
        web(m.attrs.href)
          ? ['a', { href: m.attrs.href, target: '_blank', rel: 'noreferrer', title: m.attrs.href }, 0]
          : ['span', { class: 'ftLink', title: m.attrs.href }, 0],
    })
    .addToEnd('strike', {
      parseDOM: [{ tag: 'del' }, { tag: 's' }, { style: 'text-decoration=line-through' }],
      toDOM: () => ['s', 0],
    }),
})
const md = new MarkdownIt('commonmark', { html: false }).enable('strikethrough')
md.core.ruler.after('inline', 'mentions', (state) => {
  for (const block of state.tokens) {
    const tokens = block.children
    if (!tokens) continue
    for (let i = 0; i < tokens.length - 2; i++) {
      const tok = tokens[i]
      if (
        tok.type !== 'link_open' ||
        tokens[i + 1].type !== 'text' ||
        tokens[i + 2].type !== 'link_close'
      )
        continue
      const ref = reference(String(tok.attrGet('href') || ''), tokens[i + 1].content)
      if (!ref) continue
      tok.type = 'mention'
      tok.nesting = 0
      tok.meta = ref
      tokens.splice(i + 1, 2)
    }
  }
})
const parser = new MarkdownParser(schema, md, {
  ...defaultMarkdownParser.tokens,
  s: { mark: 'strike' },
  softbreak: { node: 'hard_break' },
  mention: { node: 'mention', getAttrs: (tok) => tok.meta },
})
const writer = new MarkdownSerializer(
  {
    ...defaultMarkdownSerializer.nodes,
    mention(state, node) {
      const m = node.attrs as Mention
      state.write('[' + state.esc('@' + m.label) + '](' + target(m) + ')')
    },
    bullet_list(state, node) {
      state.renderList(node, '  ', () => '- ')
    },
  },
  {
    ...defaultMarkdownSerializer.marks,
    strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  },
)
export const readDescription = (text: string) => parser.parse(text)
export const descriptionMarkdown = (state: EditorState) => writer.serialize(state.doc)

const { nodes, marks } = schema
function inline(pattern: RegExp, type: MarkType) {
  return new InputRule(
    pattern,
    (state, match, start, end) => {
      const text = match[2]
      if (text.includes('\ufffc')) return null
      const pos = start + match[1].length
      const mark = type.create(type === marks.link ? { href: match[3] } : undefined)
      const tr = state.tr.replaceWith(
        pos,
        end,
        schema.text(text, mark.addToSet(state.selection.$from.marks())),
      )
      return tr.setSelection(TextSelection.create(tr.doc, pos + text.length)).removeStoredMark(type)
    },
    { inCodeMark: false },
  )
}
// Enter after an opening fence is the natural way to start a code sample.
const fence: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  if (
    !empty ||
    $from.parent.type !== nodes.paragraph ||
    $from.parentOffset !== $from.parent.content.size
  )
    return false
  const opening = /^```([\w-]*)$/.exec($from.parent.textContent)
  if (!opening) return false
  dispatch?.(
    state.tr
      .delete($from.start(), $from.pos)
      .setBlockType($from.start(), $from.start(), nodes.code_block, { params: opening[1] }),
  )
  return true
}
const lineBreak: Command = (state, dispatch) => {
  if (!state.selection.$from.parent.type.allowsMarkType(marks.em)) return false
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView())
  return true
}
function plugins() {
  const item = nodes.list_item
  return [
    history(),
    inputRules({
      rules: [
        wrappingInputRule(/^\s*([-+*])\s$/, nodes.bullet_list, { tight: true }),
        wrappingInputRule(/^(\d+)\.\s$/, nodes.ordered_list, (m) => ({
          order: Number(m[1]),
          tight: true,
        })),
        wrappingInputRule(/^>\s$/, nodes.blockquote),
        textblockTypeInputRule(/^(#{1,6})\s$/, nodes.heading, (m) => ({ level: m[1].length })),
        textblockTypeInputRule(/^```([\w-]*)\s$/, nodes.code_block, (m) => ({ params: m[1] })),
        inline(/(^|[^*])\*\*([^*\n]+)\*\*$/, marks.strong),
        inline(/(^|\s)__([^_\n]+)__$/, marks.strong),
        inline(/(^|[^*])\*([^*\n]+)\*$/, marks.em),
        inline(/(^|\s)_([^_\n]+)_$/, marks.em),
        inline(/()~~([^~\n]+)~~$/, marks.strike),
        inline(/()`([^`\n]+)`$/, marks.code),
        inline(/()\[([^\]\n]+)\]\((https?:\/\/[^\s]+)\)$/, marks.link),
      ],
    }),
    keymap({
      'Mod-b': toggleMark(marks.strong),
      'Mod-i': toggleMark(marks.em),
      'Mod-e': toggleMark(marks.code),
      'Mod-Shift-s': toggleMark(marks.strike),
      'Mod-z': undo,
      'Mod-Shift-z': redo,
      'Mod-y': redo,
      'Mod-Alt-0': setBlockType(nodes.paragraph),
      'Mod-Alt-1': setBlockType(nodes.heading, { level: 1 }),
      'Mod-Alt-2': setBlockType(nodes.heading, { level: 2 }),
      'Mod-Alt-3': setBlockType(nodes.heading, { level: 3 }),
      'Shift-Enter': chainCommands(exitCode, lineBreak),
      'Mod-Shift-7': wrapInList(nodes.ordered_list, { tight: true }),
      'Mod-Shift-8': wrapInList(nodes.bullet_list, { tight: true }),
      Enter: chainCommands(fence, splitListItem(item)),
      Backspace: undoInputRule,
      Tab: sinkListItem(item),
      'Shift-Tab': chainCommands(liftListItem(item), lift),
    }),
    keymap(baseKeymap),
  ]
}
export const editorState = (value: string) =>
  EditorState.create({ doc: readDescription(value), plugins: plugins() })
export const pasteMarkdown = (text: string) => Slice.maxOpen(readDescription(text).content)
