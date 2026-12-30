import { beat, calm } from './calm'

export type Tone = 'good' | 'ask'
export type Burst = { x: number; y: number; tone: Tone; count: number }
export type Run = { from: Element; to: Element; tone: Tone; count: number }
type Effect = { burst: Burst } | { run: Run }
let draw: ((e: Effect) => void) | undefined
/** The canvas behind everything draws what flies without words. */
export const listen = (next?: (e: Effect) => void) => {
  draw = next
}
export const node = (id: string) => document.querySelector(`.ob [data-node='${id}']`)
export const middle = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
export function burst(el: Element | null, tone: Tone = 'good', count = 18) {
  if (el && !calm()) draw?.({ burst: { ...middle(el), tone, count } })
}
/** Light runs from one place to another. */
export async function run(from: Element | null, to: Element | null, tone: Tone = 'good', count = 7) {
  if (!from || !to || calm()) return
  draw?.({ run: { from, to, tone, count } })
  await beat(620)
}
/** A piece of knowledge with its words on it, on its way to somebody. */
export async function fly(
  from: Element | null,
  to: Element | null,
  text: string,
  { tone = 'good', delay = 0, takes = 760 }: { tone?: Tone; delay?: number; takes?: number } = {},
) {
  const root = document.querySelector('.ob')
  if (!from || !to || !root || calm()) return
  const a = middle(from),
    piece = document.createElement('div')
  piece.className = 'obPiece'
  piece.dataset.tone = tone
  piece.textContent = text
  piece.setAttribute('aria-hidden', 'true')
  root.append(piece)
  const b = middle(to)
  const bend = (b.x >= a.x ? 1 : -1) * Math.min(90, Math.abs(b.x - a.x) * 0.25 + 20)
  // A bow, so that several of them do not lie on top of each other.
  const at = (p: number, scale: number, opacity: number) => ({
    transform: `translate(${a.x + (b.x - a.x) * p + Math.sin(p * Math.PI) * bend}px, ${
      a.y + (b.y - a.y) * p - Math.sin(p * Math.PI) * 46
    }px) translate(-50%, -50%) scale(${scale})`,
    opacity,
  })
  const move = piece.animate(
    [at(0, 0.5, 0), at(0.12, 1.06, 1), at(0.3, 1, 1), at(0.6, 1, 1), at(0.85, 0.8, 1), at(1, 0.2, 0)],
    {
      duration: takes,
      delay,
      easing: 'cubic-bezier(.45,.05,.35,1)',
      fill: 'both',
    },
  )
  await move.finished.catch(() => undefined)
  piece.remove()
  if (to.isConnected) burst(to, tone, 9)
}
