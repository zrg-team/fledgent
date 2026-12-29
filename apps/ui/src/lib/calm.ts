/**
 * One slow clock for everything that moves without an end. The browser would draw such a thing with
 * every picture of the screen, up to 120 times a second, and the whole window with it, for as long
 * as one agent works. Moved on from here, a fading dot costs about a tenth and looks the same.
 */
type Held = { from: number; base: number; pace: number; last: number }

/**
 * Fading looks smooth with few pictures, and a movement needs those of a film. Figures made of pixels
 * have as many as a drawn film. They are on every page and move all day.
 */
const fading = 100,
  moving = 40,
  figure = 80
/** Most things that turn are gone before this, so they turn as smoothly as the screen can. */
const patience = 3000
const held = new Map<Animation, Held>()
let timer = 0

const moves = ['transform', 'translate', 'rotate', 'left', 'right', 'width', 'strokeDashoffset']
const paceOf = (effect: KeyframeEffect) =>
  effect.getKeyframes().some((k) => moves.some((m) => m in k) || 'backgroundPosition' in k)
    ? moving
    : fading

function tick() {
  const now = performance.now()
  // An element that is gone or a class that was taken off ends it. Setting the time would revive it.
  // All are asked before the first one is moved, or the browser would work out the styles for each.
  for (const run of [...held.keys()]) if (run.playState !== 'paused') held.delete(run)
  for (const [run, at] of held)
    if (now - at.last >= at.pace - 8) {
      at.last = now
      run.currentTime = at.base + now - at.from
    }
  plan()
}
/** The timer rests when nothing moves and while nobody can see the window. */
function plan() {
  clearTimeout(timer)
  timer = 0
  if (!held.size || document.hidden) return
  const pace = Math.min(...Array.from(held.values(), (at) => at.pace))
  timer = window.setTimeout(tick, pace)
}
function hold(run: Animation, pace: number) {
  if (held.has(run) || run.playState !== 'running') return
  const base = Number(run.currentTime ?? 0),
    now = performance.now()
  run.pause()
  held.set(run, { base, from: now, last: now, pace })
  plan()
}

const isEndless = (run: Animation) => run.effect?.getTiming().iterations === Infinity

/** Puts an endless animation on the slow clock. One with an end is left as it is. */
export function calm(run: Animation) {
  if (!(run.effect instanceof KeyframeEffect) || !isEndless(run)) return
  const pace = paceOf(run.effect)
  if (pace === fading) hold(run, pace)
  else window.setTimeout(() => hold(run, pace), patience)
}

/** Figures under the pointer are looked at, so they move as smoothly as anything else. */
const isLookedAt = (el: Element) => !!el.closest('button, label, .avatar, .bit')?.matches(':hover')

/**
 * Watches for endless animations of the style sheets. Those in `free` may move as they like, and
 * those in `figures` get fewer pictures from the start.
 */
export function calmDown({ free, figures }: { free: string; figures: string }) {
  document.addEventListener('animationstart', (event) => {
    const target = event.target as Element
    if (target.closest(free)) return
    const slow = !!target.closest(figures) && !isLookedAt(target)
    for (const run of target.getAnimations({ subtree: true })) {
      const mine = run instanceof CSSAnimation && run.animationName === event.animationName
      if (!mine || held.has(run)) continue
      if (slow && isEndless(run)) hold(run, figure)
      else calm(run)
    }
  })
  document.addEventListener('visibilitychange', plan)
}
