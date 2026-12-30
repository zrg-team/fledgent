import { whenCalm } from './calm'

/**
 * Something small that moves for as long as an agent works, such as a ring or a cursor. The graphics
 * card moves it, but only while it can be seen. All others are left to the page, and one of them is
 * enough to make it draw a hundred pictures a second. So each sign rests by itself while it is out of
 * view, see `data-still` in canvas.css.
 */
let watcher: IntersectionObserver | undefined
/** What has come into view or left it. Each sign that starts is a new layer, so a map that moves goes first. */
const changed = new Map<Element, boolean>()
const look = (all: IntersectionObserverEntry[]) => {
  for (const { target, isIntersecting } of all) changed.set(target, isIntersecting)
  whenCalm(show)
}
function show() {
  for (const [el, seen] of changed) el.toggleAttribute('data-still', !seen)
  changed.clear()
}

/** For `ref` of the element around whatever moves. */
export function sign(el: Element | null) {
  if (!el) return
  watcher ??= new IntersectionObserver(look)
  watcher.observe(el)
  return () => watcher!.unobserve(el)
}
