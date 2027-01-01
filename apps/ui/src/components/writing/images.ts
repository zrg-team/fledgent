import { closeHistory } from 'prosemirror-history'
import { Fragment, type Node } from 'prosemirror-model'
import { Selection, type Transaction } from 'prosemirror-state'
import type { EditorView, NodeViewConstructor } from 'prosemirror-view'
import { schema } from './markdown'

/** Where the images of a text are kept. Without it, an image in the text is only its name. */
export type Images = {
  /** Keeps a file, and says at once where it will be. Nothing for one that cannot be kept. */
  add: (file: File) => { src: string; alt: string; kept: Promise<unknown> } | undefined
  /** An image as a data URL. Nothing for one that is not on this computer. */
  show: (src: string) => Promise<string> | undefined
  open: (url: string, name: string) => void
}
const { nodes } = schema

/** Puts images where the caret is, or at another place. In the file each has a line of its own. */
export function insertImages(
  view: EditorView,
  files: File[],
  images: Images,
  line: boolean,
  at?: number,
) {
  const made = files.flatMap((file) => images.add(file) ?? [])
  if (!made.length) return
  const { tr } = view.state
  if (at === undefined) tr.deleteSelection()
  else tr.setSelection(Selection.near(tr.doc.resolve(at)))
  const { $from } = tr.selection
  const { parent, nodeBefore, nodeAfter } = $from
  const pictures = made.map(({ src, alt }) => nodes.image.create({ src, alt }))
  const fits = (node: Node) => parent.canReplaceWith($from.index(), $from.index(), node.type)
  if (!fits(pictures[0]))
    // Code has no images. They come right after it.
    tr.insert($from.after(), nodes.paragraph.create(null, pictures))
  else {
    const between = nodes.hard_break.create({ soft: true })
    const gap = !line && fits(between) ? between : schema.text(' ')
    const apart = (node: Node | null, space: RegExp) =>
      node?.type === between.type || (gap.isText && space.test(node?.text ?? ''))
    const row = pictures.flatMap((picture) => [picture, gap])
    if (apart(nodeAfter, /^\s/)) row.pop()
    if (nodeBefore && !apart(nodeBefore, /\s$/)) row.unshift(gap)
    tr.insert($from.pos, Fragment.from(row))
  }
  // One undo takes out the images, and not what was written right before or after them.
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.dispatch(closeHistory(view.state.tr))
  view.focus()
  for (const { src, kept } of made) kept.catch(() => withdraw(view, src))
}
/** Takes out an image, and with it the line or the space that it came with. */
function takeOut(tr: Transaction, pos: number) {
  tr.delete(pos, pos + 1)
  const { nodeBefore, nodeAfter } = tr.doc.resolve(pos)
  const double =
    nodeAfter?.type === nodes.hard_break
      ? !nodeBefore || nodeBefore.type === nodes.hard_break
      : /^\s/.test(nodeAfter?.text ?? '') && (!nodeBefore || /\s$/.test(nodeBefore.text ?? ''))
  return double ? tr.delete(pos, pos + 1) : tr
}
/** An image that could not be kept would only be a broken link. */
function withdraw(view: EditorView, src: string) {
  if (view.isDestroyed) return
  const { tr } = view.state
  view.state.doc.descendants((node, pos) => {
    if (node.type === nodes.image && node.attrs.src === src) takeOut(tr, tr.mapping.map(pos))
  })
  view.dispatch(tr.setMeta('addToHistory', false))
}

function cross() {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = icon.appendChild(document.createElementNS(icon.namespaceURI, 'path'))
  icon.setAttribute('viewBox', '0 0 24 24')
  path.setAttribute('d', 'M18 6 6 18M6 6l12 12')
  return icon
}
/** An image in the text. A click opens it, and its button takes it out again. */
export const image =
  (
    of: () => Images | undefined,
    names: () => Record<'open' | 'remove' | 'gone', string>,
  ): NodeViewConstructor =>
  (node, view, getPos) => {
    const { src, alt } = node.attrs as { src: string; alt: string | null }
    const name = alt || src
    const dom = document.createElement('span')
    dom.className = 'ftImage'
    dom.textContent = name
    const shown = of()?.show(src)
    shown?.then(
      async (url) => {
        const img = document.createElement('img')
        img.alt = name
        img.src = url
        // The text moves once, when the image is ready.
        await img.decode().catch(() => {})
        const button = (label: string, act: () => void) => {
          const el = document.createElement('button')
          el.type = 'button'
          el.ariaLabel = label
          el.tabIndex = -1
          el.addEventListener('click', act)
          return el
        }
        const open = button(names().open + ' · ' + name, () => of()?.open(url, name))
        open.append(img)
        const remove = button(names().remove, () => {
          const pos = getPos()
          if (pos !== undefined) view.dispatch(closeHistory(takeOut(view.state.tr, pos)))
          view.focus()
        })
        remove.className = 'iconBtn small'
        remove.dataset.tip = names().remove
        remove.append(cross())
        dom.replaceChildren(open, remove)
        dom.dataset.shown = ''
      },
      () => {
        dom.dataset.gone = ''
        dom.title = names().gone
      },
    )
    return { dom, stopEvent: (e) => e.target instanceof Element && !!e.target.closest('button') }
  }
