import type { EditorView } from 'prosemirror-view'

/** Keeps something at a place in the text, inside the window, until it goes away again. */
export function anchored(el: HTMLElement, view: EditorView, pos: number) {
  function place() {
    if (view.isDestroyed || pos > view.state.doc.content.size) return
    const rect = view.coordsAtPos(pos)
    const { offsetWidth: width, offsetHeight: height } = el
    const top = rect.bottom + 7 + height <= innerHeight - 8 ? rect.bottom + 7 : rect.top - 7 - height
    el.style.left = Math.max(8, Math.min(rect.left - 8, innerWidth - width - 8)) + 'px'
    el.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
  }
  place()
  const watch = new ResizeObserver(place)
  watch.observe(el)
  window.addEventListener('resize', place)
  document.addEventListener('scroll', place, true)
  return () => {
    watch.disconnect()
    window.removeEventListener('resize', place)
    document.removeEventListener('scroll', place, true)
  }
}
