import { Component, createRef, type ReactNode } from 'react'
import { unseen } from '../lib/sight'

const how = { duration: 220, easing: 'cubic-bezier(0.22, 0.9, 0.26, 1)' }
/** Diagrams move their nodes themselves, and a terminal is a picture. */
const own = '.canvas, .xterm, iframe, svg'
/** With more than that, something else is on the page, and each of them would be a layer of its own. */
const many = 80
/** So many elements are looked at, from the outside to the inside. */
const most = 1500

type Spots = Map<Element, DOMRect>
/** Where everything is that can be seen. What is inside of something that cannot be seen is left out. */
function spotsIn(root: Element): Spots {
  const spots: Spots = new Map(),
    { top, bottom } = root.getBoundingClientRect()
  let row = [root]
  while (row.length && spots.size < most) {
    const inside: Element[] = []
    for (const el of row) {
      const box = el.getBoundingClientRect()
      if (!box.width || !box.height || box.bottom < top || box.top > bottom) continue
      spots.set(el, box)
      if (!el.matches(own)) inside.push(...el.children)
    }
    row = inside
  }
  return spots
}

/** What has come or says something else now. Only the outermost of them. */
function newOnes(records: MutationRecord[]) {
  const all = new Set<Element>()
  for (const { type, target, addedNodes } of records) {
    const nodes = type === 'childList' ? addedNodes : [target]
    for (const node of nodes) {
      const el = node instanceof Element ? node : node.parentElement
      if (el?.isConnected && !el.closest(own)) all.add(el)
    }
  }
  return [...all].filter((el) => {
    for (let up = el.parentElement; up; up = up.parentElement) if (all.has(up)) return false
    return true
  })
}

/** Everything that has another place now, and how far it is from the old one. Its parts come with it. */
function moved(spots: Spots) {
  const shifts = new Map<Element, [number, number]>(),
    all: [Element, number, number][] = []
  for (const [el, old] of spots) {
    if (!el.isConnected) continue
    const box = el.getBoundingClientRect(),
      [left, above] = (el.parentElement && shifts.get(el.parentElement)) || [0, 0],
      [x, y] = [old.left - box.left, old.top - box.top]
    shifts.set(el, [x, y])
    if (Math.abs(x - left) > 0.5 || Math.abs(y - above) > 0.5) all.push([el, x - left, y - above])
  }
  return all
}

let again: (() => void) | undefined
/**
 * The next change of the page is a newer answer to what it already shows. Called in the same transition
 * as that change, so both are one step for React.
 */
export const soften = () => again?.()

type Before = { watch: MutationObserver; spots: Spots }
/**
 * The page. When a newer answer takes the place of a kept one, only what is different comes in softly, and
 * what has to make room for it glides there. Nothing waits for that: the page can be used meanwhile.
 */
export class Soft extends Component<{ children: ReactNode }, { turn: number }> {
  state = { turn: 0 }
  private root = createRef<HTMLDivElement>()

  componentDidMount() {
    again = () => this.setState(({ turn }) => ({ turn: turn + 1 }))
  }
  componentWillUnmount() {
    again = undefined
  }
  /** React calls it right before it changes the page. */
  getSnapshotBeforeUpdate(_: unknown, { turn }: { turn: number }): Before | null {
    if (turn === this.state.turn || unseen()) return null
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    const root = this.root.current!,
      spots = spotsIn(root),
      watch = new MutationObserver(() => {})
    watch.observe(root, { subtree: true, childList: true, characterData: true })
    return { watch, spots }
  }
  componentDidUpdate(_: unknown, __: unknown, before: Before | null) {
    if (!before) return
    const changes = before.watch.takeRecords(),
      fresh = newOnes(changes)
    before.watch.disconnect()
    if (!changes.length || fresh.length > many) return
    for (const el of fresh) el.animate({ opacity: [0, 1] }, how)
    const all = moved(before.spots)
    if (all.length > many) return
    for (const [el, x, y] of all) el.animate({ translate: [`${x}px ${y}px`, '0 0'] }, how)
  }
  render() {
    return (
      <div className="stage" ref={this.root}>
        {this.props.children}
      </div>
    )
  }
}
