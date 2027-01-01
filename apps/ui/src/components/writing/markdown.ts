import MarkdownIt, { type Token } from 'markdown-it'
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
  schema as common,
  type MarkdownSerializerState,
} from 'prosemirror-markdown'
import { Schema, type Node } from 'prosemirror-model'
import { tableMarkdown, tableNodes, tableTokens } from './table'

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

export const schema = new Schema({
  nodes: common.spec.nodes
    // Both are a single line in Markdown.
    .update('heading', { ...common.nodes.heading.spec, content: '(text | image | mention)*' })
    .append(tableNodes)
    // `checked` is null for an item without a box.
    .update('list_item', {
      ...common.nodes.list_item.spec,
      attrs: { checked: { default: null } },
      parseDOM: [
        {
          tag: 'li',
          getAttrs: (el) => ({
            checked: el.dataset.checked === undefined ? null : el.dataset.checked === 'true',
          }),
        },
      ],
      toDOM: (n) => [
        'li',
        n.attrs.checked === null ? {} : { 'data-checked': String(n.attrs.checked) },
        0,
      ],
    })
    // `soft` is a line that simply goes on in the next one of the file. It stays like that there.
    .update('hard_break', { ...common.nodes.hard_break.spec, attrs: { soft: { default: false } } })
    // A task file is untrusted. Opening the editor must not load remote resources, so here an image is
    // only its name. `images.ts` shows those that lie beside the task.
    .update('image', {
      ...common.nodes.image.spec,
      toDOM: (n) => [
        'span',
        { class: 'ftImage', 'data-src': n.attrs.src, 'data-alt': n.attrs.alt },
        n.attrs.alt || n.attrs.src,
      ],
      parseDOM: [
        {
          tag: 'span.ftImage[data-src]',
          getAttrs: ({ dataset: { src, alt } }) => ({ src, alt: alt ?? null }),
        },
        // The image itself has no place in the text.
        { tag: 'img[src^="data:"]', ignore: true },
        ...common.nodes.image.spec.parseDOM!,
      ],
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
const md = new MarkdownIt('commonmark', { html: false }).enable(['strikethrough', 'table'])
// The box of an item stands in its first text. One with a backslash is a token of another type here.
md.core.ruler.after('inline', 'boxes', ({ tokens }) => {
  tokens.forEach((item, i) => {
    const first = tokens[i + 2]?.children?.[0]
    if (item.type !== 'list_item_open' || tokens[i + 1].type !== 'paragraph_open') return
    const box = first?.type === 'text' && /^\[([ xX])\](?:\s+|$)/.exec(first.content)
    if (!box) return
    item.meta = { checked: box[1] !== ' ' }
    first.content = first.content.slice(box[0].length)
  })
})
// Earlier versions left the backslash of a line break in front of a block that starts right below it.
md.core.ruler.after('inline', 'breaks', ({ tokens }) => {
  tokens.forEach((text, i) => {
    const last = text.type === 'inline' && text.children?.at(-1)
    const next = tokens[i + 2]
    if (last && last.type === 'text' && next?.map && next.map[0] === tokens[i - 1].map?.[1])
      last.content = last.content.replace(/\\$/, '')
  })
})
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
// Items stand close together, unless a paragraph in one of them says otherwise.
function tight(tokens: Token[], i: number) {
  const { level } = tokens[i]
  while (tokens[++i].level > level)
    if (tokens[i].level === level + 2 && tokens[i].type === 'paragraph_open') return tokens[i].hidden
  return true
}
const parser = new MarkdownParser(schema, md, {
  ...defaultMarkdownParser.tokens,
  s: { mark: 'strike' },
  ...tableTokens,
  bullet_list: { block: 'bullet_list', getAttrs: (_, all, i) => ({ tight: tight(all, i) }) },
  ordered_list: {
    block: 'ordered_list',
    getAttrs: (tok, all, i) => ({ order: Number(tok.attrGet('start') ?? 1), tight: tight(all, i) }),
  },
  list_item: { block: 'list_item', getAttrs: (tok) => ({ checked: tok.meta?.checked ?? null }) },
  softbreak: { node: 'hard_break', attrs: { soft: true } },
  mention: { node: 'mention', getAttrs: (tok) => tok.meta },
})
const isBreak = (node?: Node | null) => node?.type.name === 'hard_break'
/** Text at the start of a line must not turn into a heading, a list or a table. */
const plainStart = (text: string) =>
  text
    .replace(/^(\s*\d+)\)(?=\s|$)/, '$1\\)')
    .replace(/^(?==+\s*$)/, '\\')
    .replace(/^(?=[|:][\s|:-]*$)/, '\\')
/** A heading needs no empty line around it, and one would push the items of its list apart. */
function besideHeading(state: MarkdownSerializerState, node: Node, parent: Node, index: number) {
  const inner = state as unknown as { inTightList: boolean; flushClose: (lines: number) => void }
  const beside = [node, parent.maybeChild(index - 1)].some((x) => x?.type.name === 'heading')
  if (index && beside && inner.inTightList) inner.flushClose(1)
}
const { nodes: write } = defaultMarkdownSerializer
const writer = new MarkdownSerializer(
  {
    ...write,
    table: tableMarkdown,
    heading(state, node, parent, index) {
      besideHeading(state, node, parent, index)
      write.heading(state, node, parent, index)
    },
    paragraph(state, node, parent, index) {
      besideHeading(state, node, parent, index)
      write.paragraph(state, node, parent, index)
    },
    list_item(state, node) {
      const { checked } = node.attrs
      if (checked !== null && node.firstChild?.type.name === 'paragraph')
        state.write(checked ? '[x] ' : '[ ] ')
      state.renderContent(node)
    },
    text(state, node, parent, index) {
      const line = parent.type.name === 'paragraph' && (!index || isBreak(parent.child(index - 1)))
      if (line && !node.marks.some((m) => m.type.name === 'link'))
        state.text(plainStart(state.esc(node.text!, true)), false)
      else write.text(state, node, parent, index)
    },
    hard_break(state, node, parent, index) {
      const alone = !index || isBreak(parent.child(index - 1)) || isBreak(parent.maybeChild(index + 1))
      if (node.attrs.soft && !alone && index + 1 < parent.childCount) state.write('\n')
      else write.hard_break(state, node, parent, index)
    },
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
export const readMarkdown = (text: string) => parser.parse(text)

// ---------- A single line ----------

// It has no blocks, so `1.` or `#` at its start are only text, and need no backslash.
const [begin, , end] = md.parse('x', {})
const inline: typeof md = Object.create(md, {
  parse: { value: (text: string) => [begin, ...md.parseInline(text, {}), end] },
})
const lineParser = new MarkdownParser(schema, inline, parser.tokens)
const lineWriter = new MarkdownSerializer(
  {
    ...writer.nodes,
    text(state, node, parent, index) {
      if (node.marks.some((m) => m.type.name === 'link')) write.text(state, node, parent, index)
      else state.text(state.esc(node.text!), false)
    },
  },
  writer.marks,
)
export const readLine = (text: string) => lineParser.parse(text.trim().replace(/\s*[\r\n]\s*/g, ' '))
/** A single line as people read it. An image is its name. */
export function plainLine(text: string) {
  const doc = readLine(text)
  return doc.textBetween(0, doc.content.size, ' ', (n) => n.type.spec.leafText?.(n) ?? n.attrs.alt ?? '')
}
export const markdownOf = (doc: Node, line = false) =>
  line ? lineWriter.serialize(doc).replace(/\\?\n/g, ' ') : writer.serialize(doc)
