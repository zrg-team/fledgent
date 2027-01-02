import type { FirstPage } from '../services/api'

/** What is a field of its own, what is a figure on it, and what is a line of text. */
const plates = '.sideSearch, .heading .btn, .project, .projectAdd'
const figures = '.sideBrand .bit, .sideItem > :is(svg, .avatar), .projectPlate, .projectNow > .bone'
const lines =
  '.sideBrand b, .sideName, .sideTitle > span, .heading :is(h1, .sub), .projectHead :is(b, small), .project :is(dd, dt, footer > span)'

/**
 * The places of what is on the first page. The window paints them in grey while the browser starts, when
 * it has no picture that is still right.
 */
export function bones(): FirstPage {
  const all: FirstPage['bones'] = [],
    sheet = document.querySelector('.stage')?.getBoundingClientRect()
  const add = (el: Element, box: DOMRect, round: number, plate: 0 | 1) => {
    // A card that goes on below the edge is cut there.
    const end = el.closest('.stage') && sheet ? sheet.bottom : innerHeight,
      height = Math.min(box.bottom, end) - box.top
    if (box.width > 0 && height > 0)
      all.push(
        [box.left, box.top, box.width, height, round, plate].map(Math.round) as (typeof all)[number],
      )
  }
  const each = (which: string, run: (el: Element) => void) =>
    document.querySelectorAll(which).forEach(run)
  const corner = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 6
  each(plates, (el) => add(el, el.getBoundingClientRect(), corner(el), 1))
  each(figures, (el) => add(el, el.getBoundingClientRect(), corner(el), 0))
  each(lines, (el) => {
    const text = document.createRange()
    text.selectNodeContents(el)
    const { left, top, width, height } = text.getBoundingClientRect(),
      // A long name is cut with an ellipsis. The bar is as high as the small letters.
      wide = Math.min(width, el.getBoundingClientRect().width),
      high = height * 0.48
    add(el, new DOMRect(left, top + (height - high) / 2, wide, high), 4, 0)
  })
  return { size: [innerWidth, innerHeight], bones: all }
}
