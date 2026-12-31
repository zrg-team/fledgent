/** Where dialogs and popovers go: in the app, so that they have its colors, and outside every page. */
export const above = () => document.querySelector('.app') ?? document.body

/** The button that each open popover belongs to. */
const openers = new WeakMap<Element, HTMLElement>()
export const opens = (popover: Element, button: HTMLElement | null) =>
  void (button && openers.set(popover, button))
/** A popover that was opened in `box` belongs to it, although it is outside of it on the page. */
export function belongs(box: Element, target: Node) {
  const popover = target instanceof Element && target.closest('.popAt')
  return box.contains(target) || (!!popover && box.contains(openers.get(popover) ?? null))
}
export const hasPopover = (box: Element) =>
  [...document.querySelectorAll('.popAt')].some((x) => box.contains(openers.get(x) ?? null))
