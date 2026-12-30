import { unseen } from './sight'
/**
 * One slow clock for everything that moves without an end. The browser would draw such a thing with
 * every picture of the screen, up to 120 times a second, and the whole window with it, for as long
 * as one agent works. Moved on from here, a fading dot costs about a tenth and looks the same.
 */
type Held = { from: number; base: number; pace: number; last: number }

/**
 * Fading looks smooth with few pictures, and a movement needs those of a film. Twelve a second are
 * enough for a map with many small things that move. Figures made of pixels have as many as a drawn
 * film. They are on every page and move all day, and each picture costs the same as for a large thing.
 *
 * All of these are multiples of one step, and everything moves on it. Two things that move at different
 * times would need twice as many pictures.
 */
const step = 40
const fading = 3 * step,
  moving = step,
  many = 2 * step,
  figure = 3 * step
/** How many times something with this pace has moved since the page was opened. */
const count = (at: number, pace: number) => Math.floor((at + 1) / pace)
/** A timer leaves out the part after the point, and then it would be too early. */
const untilNext = (pace: number) => Math.ceil(pace - (performance.now() % pace))
/** Waits for the next move of the others, for something that changes the page by itself all the time. */
export const onBeat = () => new Promise<void>((done) => setTimeout(done, untilNext(many)))
/** Most things that turn are gone before this, so they turn as smoothly as the screen can. */
const patience = 3000
/** Figures rest when somebody has worked in another window for this long. */
const alone = 60_000
const held = new Map<Animation, Held>()
let timer = 0,
  resting = false

const moves = ['transform', 'translate', 'rotate', 'left', 'right', 'width', 'strokeDashoffset']
const paceOf = (effect: KeyframeEffect) =>
  effect.getKeyframes().some((k) => moves.some((m) => m in k) || 'backgroundPosition' in k)
    ? moving
    : fading
/** An animation of the style sheets is the same everywhere, so it is only looked at once. */
const paces = new Map<string, number>()
function paceNamed(run: Animation) {
  const { animationName: name } = run as Partial<CSSAnimation>
  const pace = (name && paces.get(name)) || paceOf(run.effect as KeyframeEffect)
  if (name) paces.set(name, pace)
  return pace
}

const awake = () => [...held].filter(([, at]) => !resting || at.pace !== figure)
/** On a map, but far outside of the view, see canvas/away.ts. */
const isAway = ({ effect }: Animation) => !!(effect as KeyframeEffect).target?.closest('[data-away]')
function tick() {
  const now = performance.now()
  // An element that is gone or a class that was taken off ends it. Setting the time would revive it.
  // All are asked before the first one is moved, or the browser would work out the styles for each.
  for (const run of [...held.keys()]) if (run.playState !== 'paused') held.delete(run)
  for (const [run, at] of awake())
    if (count(now, at.pace) !== count(at.last, at.pace)) {
      at.last = now
      if (!isAway(run)) run.currentTime = at.base + now - at.from
    }
  plan()
}
/** The timer rests when nothing moves and while nobody can see the window. */
function plan() {
  clearTimeout(timer)
  timer = 0
  const all = unseen() ? [] : awake()
  if (all.length) timer = window.setTimeout(tick, untilNext(Math.min(...all.map(([, at]) => at.pace))))
}
function hold(run: Animation, pace: number) {
  if (held.has(run) || run.playState !== 'running') return
  const base = Number(run.currentTime ?? 0),
    now = performance.now()
  run.pause()
  held.set(run, { base, from: now, last: now, pace })
  plan()
}
/** Lets the figures rest, or go on from where they stopped. */
export function rest(on: boolean) {
  if (on === resting) return
  resting = on
  const now = performance.now()
  for (const [run, at] of held)
    if (!on && at.pace === figure && run.playState === 'paused')
      Object.assign(at, { base: Number(run.currentTime ?? 0), from: now })
  plan()
}

const isEndless = (run: Animation) => run.effect?.getTiming().iterations === Infinity

/**
 * Puts an endless animation on the slow clock. One with an end is left as it is. What is `among` others
 * like it gets few pictures from the start. It often starts anew, so it would never be calm otherwise.
 */
export function calm(run: Animation, among?: 'crowd' | 'figures') {
  if (!(run.effect instanceof KeyframeEffect) || !isEndless(run)) return
  if (among) return hold(run, among === 'crowd' ? many : figure)
  const pace = paceNamed(run)
  if (pace === fading) hold(run, pace)
  else window.setTimeout(() => hold(run, pace), patience)
}

/** Figures under the pointer are looked at, so they move as smoothly as anything else. */
const isLookedAt = (el: Element) => !!el.closest('button, label, .avatar, .bit')?.matches(':hover')

/**
 * Watches for endless animations of the style sheets. Those in `free` may move as they like. Those in
 * `figures` and in a `crowd` get fewer pictures from the start.
 */
export function calmDown({ free, figures, crowd }: Record<'free' | 'figures' | 'crowd', string>) {
  const kindOf = (target: Element) =>
    target.closest(figures)
      ? isLookedAt(target)
        ? undefined
        : 'figures'
      : target.closest(crowd)
        ? 'crowd'
        : undefined
  let started = new Map<Element, Set<string>>()
  /**
   * A page that opens starts hundreds of them in one picture. The browser goes through all that move to
   * find those of one element, so it is asked once. And all are found before the first one is stopped,
   * or it would work out the styles again for each.
   */
  function takeOver() {
    const from = started
    started = new Map()
    const found = document.getAnimations().flatMap((run) => {
      const { target } = (run.effect as KeyframeEffect | null) ?? {}
      const isNew =
        target &&
        run instanceof CSSAnimation &&
        from.get(target)?.has(run.animationName) &&
        !held.has(run)
      return isNew ? [[run, kindOf(target)] as const] : []
    })
    for (const [run, kind] of found) calm(run, kind)
  }
  document.addEventListener('animationstart', (event) => {
    const target = event.target as Element
    if (target.closest(free)) return
    // Still before this picture is drawn.
    if (!started.size) requestAnimationFrame(takeOver)
    const names = started.get(target) ?? new Set()
    started.set(target, names.add(event.animationName))
  })
  document.addEventListener('visibilitychange', plan)
  let later = 0
  const wake = () => {
    clearTimeout(later)
    rest(false)
  }
  const leave = () => {
    clearTimeout(later)
    if (!document.hasFocus()) later = window.setTimeout(() => rest(true), alone)
  }
  addEventListener('focus', wake)
  addEventListener('blur', leave)
  // Whoever has the pointer over the window looks at it, also while another one has the keyboard.
  document.documentElement.addEventListener('pointerenter', wake)
  document.documentElement.addEventListener('pointerleave', leave)
  leave()
}
