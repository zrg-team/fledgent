import { unseen } from './sight'
/**
 * One slow clock for everything that moves without an end. The browser would draw such a thing with
 * every picture of the screen, up to 120 times a second, and the whole window with it, for as long
 * as one agent works. Moved on from here, a fading dot costs about a tenth and looks the same.
 */
type Held = { from: number; base: number; pace: number; last: number; within?: Element }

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
/** Nobody has touched the page for this long, so they are probably not here. */
const left = 5 * 60_000
const held = new Map<Animation, Held>()
/**
 * What moves in a crowd. While somebody uses the page the browser moves it by itself, with each picture
 * of the screen and beside the work of the page: with twelve pictures a second a light on a line jumps,
 * and on the slow clock all of them stand still whenever React draws.
 */
const crowd = new Set<Animation>()
let timer = 0,
  resting = false,
  watched = true,
  hushed = false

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

/** The figures that are out of view, for example further down in a long list. */
const hidden = new Set<Element>()
const awake = () =>
  [...held].filter(([, at]) => !(resting && at.pace === figure) && !(at.within && hidden.has(at.within)))
/** On a map, but far outside of the view, see canvas/away.ts. */
const isAway = ({ effect }: Animation) => !!(effect as KeyframeEffect).target?.closest('[data-away]')
/**
 * An element that is gone or a class that was taken off ends it. Setting the time would revive it. All
 * are asked before the first one is moved, or the browser would work out the styles for each.
 */
function sweep() {
  let left = false
  for (const [run, { within }] of [...held])
    if (run.playState !== 'paused') {
      held.delete(run)
      left ||= !!within
    }
  if (!left) return
  const used = new Set([...held.values()].map((at) => at.within))
  for (const el of watching)
    if (!used.has(el)) {
      watcher!.unobserve(el)
      watching.delete(el)
      hidden.delete(el)
    }
}
function tick() {
  const now = performance.now()
  sweep()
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
  const all = unseen() || hushed ? [] : awake()
  if (all.length) timer = window.setTimeout(tick, untilNext(Math.min(...all.map(([, at]) => at.pace))))
}
/**
 * A page with a hundred projects has hundreds of figures, and only some of them can be seen. The others
 * stand still. One that comes into view is at once where it would be by now, so nobody notices it.
 */
let watcher: IntersectionObserver | undefined
const watching = new Set<Element>()
function look(all: IntersectionObserverEntry[]) {
  const seen = new Set<Element>()
  for (const { target, isIntersecting } of all)
    if (!isIntersecting) hidden.add(target)
    else if (hidden.delete(target)) seen.add(target)
  sweep()
  const now = performance.now()
  if (seen.size && !resting && !hushed)
    for (const [run, at] of held)
      if (at.within && seen.has(at.within)) run.currentTime = at.base + now - at.from
  plan()
}
/** On a map a node that is far away rests with everything on it, so its figures are not looked at. */
function watchOver(run: Animation) {
  const { target } = run.effect as KeyframeEffect
  if (!target || target.closest('.canvas')) return
  const within = target.closest('.avatar, .bit') ?? target
  watcher ??= new IntersectionObserver(look)
  if (!watching.has(within)) watcher.observe(within)
  watching.add(within)
  return within
}
function hold(run: Animation, pace: number, within?: Element) {
  if (held.has(run) || run.playState !== 'running') return
  const base = Number(run.currentTime ?? 0),
    now = performance.now()
  run.pause()
  held.set(run, { base, from: now, last: now, pace, within })
  plan()
}
/** What has stood still goes on from there. It must not jump to where it would be by now. */
function goOn(is: (pace: number) => boolean = () => true) {
  const now = performance.now()
  for (const [run, at] of held)
    if (is(at.pace) && run.playState === 'paused')
      Object.assign(at, { base: Number(run.currentTime ?? 0), from: now })
}
/** Lets the figures rest, or go on. */
export function rest(on: boolean) {
  if (on === resting) return
  resting = on
  if (!on) goOn((pace) => pace === figure)
  plan()
}

/** Lets the crowd move freely, or puts it on the slow clock. */
export function watch(on: boolean) {
  watched = on
  settle()
}
/**
 * While somebody moves a map nobody looks at what is small on it. The page draws each picture then, and
 * would work out the styles of everything that moves freely as well. So all of it stands still.
 */
export function hush(on: boolean) {
  if (on === hushed) return
  hushed = on
  if (!on) goOn()
  settle()
  plan()
  if (on) return
  for (const tell of later) tell()
  later.clear()
}
const later = new Set<() => void>()
/** For what has to wait until no map moves. */
export function whenCalm(tell: () => void) {
  if (hushed) later.add(tell)
  else tell()
}
/** Whether somebody moves a map at this moment. */
export const isHushed = () => hushed
let free = true
function settle() {
  const on = watched && !hushed
  if (on === free) return
  free = on
  // All are asked first, or the browser would work out the styles for each.
  for (const run of [...crowd]) if (!['running', 'paused'].includes(run.playState)) crowd.delete(run)
  for (const run of crowd)
    if (!on) hold(run, many)
    else if (held.delete(run)) run.play()
  plan()
}
/** What has left the page does not have to be known any more. */
function join(run: Animation) {
  if (crowd.size >= full) {
    for (const one of [...crowd]) if (one.playState === 'idle') crowd.delete(one)
    full = Math.max(200, 2 * crowd.size)
  }
  crowd.add(run)
  if (!free) hold(run, many)
}
let full = 200

const isEndless = (run: Animation) => run.effect?.getTiming().iterations === Infinity

/**
 * Puts an endless animation on the slow clock. One with an end is left as it is. What is `among` others
 * like it is a `crowd` that moves freely as long as somebody is here, or `figures` that never do.
 */
export function calm(run: Animation, among?: 'crowd' | 'figures') {
  if (!(run.effect instanceof KeyframeEffect) || !isEndless(run)) return
  if (among === 'crowd') return join(run)
  if (among) return hold(run, figure, watchOver(run))
  const pace = paceNamed(run)
  if (pace === fading) hold(run, pace)
  else window.setTimeout(() => hold(run, pace), patience)
}

/** Figures under the pointer are looked at, so they move as smoothly as anything else. */
const isLookedAt = (el: Element) => !!el.closest('button, label, .avatar, .bit')?.matches(':hover')

/**
 * Watches for endless animations of the style sheets. Those in `free` may move as they like, those in a
 * `crowd` as long as somebody is here. Those in `figures` get fewer pictures from the start.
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
  let later = 0,
    idle = 0,
    touched = 0
  const wake = () => {
    clearTimeout(later)
    rest(false)
    touch()
  }
  const leave = () => {
    clearTimeout(later)
    if (!document.hasFocus())
      later = window.setTimeout(() => {
        rest(true)
        watch(false)
      }, alone)
  }
  /** Somebody is here. The pointer tells it a hundred times a second, which is far too often. */
  function touch() {
    const now = performance.now()
    if (watched && now - touched < 1000) return
    touched = now
    watch(true)
    clearTimeout(idle)
    idle = window.setTimeout(() => watch(false), left)
  }
  for (const what of ['pointermove', 'pointerdown', 'keydown', 'wheel'])
    addEventListener(what, touch, { passive: true, capture: true })
  addEventListener('focus', wake)
  addEventListener('blur', leave)
  // Whoever has the pointer over the window looks at it, also while another one has the keyboard.
  document.documentElement.addEventListener('pointerenter', wake)
  document.documentElement.addEventListener('pointerleave', leave)
  leave()
}
