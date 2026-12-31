import type { NodeViewConstructor } from 'prosemirror-view'

/** An item with a box to tick. All other items of a list are as they are. */
export const boxes =
  (label: () => string): NodeViewConstructor =>
  (node, view, getPos) => {
    const dom = document.createElement('li')
    const { checked } = node.attrs
    if (checked === null) return { dom, contentDOM: dom }
    dom.dataset.checked = String(checked)
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = checked
    box.contentEditable = 'false'
    box.setAttribute('aria-label', label())
    box.addEventListener('change', () => {
      const pos = getPos()
      if (pos !== undefined) view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', box.checked))
    })
    const contentDOM = document.createElement('div')
    dom.append(box, contentDOM)
    return { dom, contentDOM, stopEvent: (e) => e.target === box }
  }
