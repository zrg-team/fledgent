import { useEffect, useRef } from 'react'
import { lastCards, type Card } from '../features/projects/card'
import { useI18n } from '../i18n/I18nProvider'
import { demo, native, opening, type Point } from '../services/api'
import { useTheme } from '../theme/store'
import { bones } from './bones'

const root = document.documentElement
/** There the window paints the frame of the app by itself, without a title bar. See `opening.rs`. */
export const framed = native && navigator.userAgent.includes('Windows')

let done: () => void
/**
 * The page is on the screen, and the window has a picture of it for its next start. What is only true
 * right now waits for that, or the next start would begin with it.
 */
export const opened = new Promise<void>((open) => (done = open))

/** The window already shows what was on the page the last time, and not only its frame. */
let painted = false
/** The window shows this page only when it is drawn. */
export async function waitInFrame() {
  if (!native) return done()
  root.dataset.opening = ''
  if (framed && !demo) painted = await opening.painted().catch(() => false)
}

/**
 * While its picture is taken, nothing on the page is pointed at, or the next start would show that too.
 * Whoever clicks then, or already on the picture of the last time, gets there right after it.
 */
function holdClicks() {
  let last: Point | undefined
  const note = (e: MouseEvent) => (last = [e.clientX, e.clientY])
  document.addEventListener('click', note)
  root.dataset.opening = 'seen'
  return {
    note: (at: Point | null) => (last ??= at ?? undefined),
    go() {
      document.removeEventListener('click', note)
      delete root.dataset.opening
      if (last)
        document
          .elementFromPoint(...last)
          ?.closest<HTMLElement>('button, a')
          ?.click()
    },
  }
}

/** The page comes out of what the window shows as a whole, once it knows what to show. */
export function useOpening({
  ready,
  error,
  listed,
}: {
  /** The first answer has arrived. */
  ready: boolean
  error: unknown
  listed: Pick<Card, 'id' | 'name' | 'root' | 'icon'>[]
}) {
  const { locale } = useI18n(),
    theme = useTheme()
  const known = ready || lastCards.length > 0,
    look = JSON.stringify([locale, theme, listed.map((a) => [a.id, a.name, a.root, a.icon])]),
    /** What the picture for the next start shows. */
    pictured = useRef<string>(undefined)
  useEffect(() => {
    if (root.dataset.opening !== '') return
    const open = () => {
      // Between a page and its picture there is nothing to see.
      const curtain = painted ? undefined : hang(),
        clicks = holdClicks()
      void reached()
        .then(opening.drawn)
        .then(clicks.note)
        .catch(() => {})
        .then(() => curtain && lift(curtain))
        .then(() => {
          // A page that knows nothing yet, or that shows a problem, is none to begin with.
          if (!known || error || demo || !framed) return
          pictured.current = look
          return opening.keep(bones())
        })
        .catch(() => {})
        .then(clicks.go)
        .then(done)
    }
    if (known) return open()
    // Just after the start of the computer, the first list can take a while.
    const late = setTimeout(open, 250)
    return () => clearTimeout(late)
  }, [known])
  useEffect(() => {
    if (pictured.current === undefined || pictured.current === look) return
    pictured.current = undefined
    void opened.then(opening.outdated).catch(() => {})
  }, [look])
}

/** The same frame once more, above the page. */
function hang() {
  const curtain = document.createElement('div'),
    bar = framed ? '<div class="windowBar"></div>' : ''
  curtain.className = 'app curtain'
  curtain.innerHTML = `<div class="sidePanel"></div><div class="frame">${bar}<div class="stage"></div></div>`
  document.body.append(curtain)
  return curtain
}
async function lift(curtain: Element) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const easing = 'cubic-bezier(0.22, 0.9, 0.26, 1)'
  if (!calm) await curtain.animate({ opacity: 0 }, { duration: 140, easing, fill: 'forwards' }).finished
  curtain.remove()
}

/** When the first picture is really there. The graphics card can need long for it. */
const reached = () =>
  new Promise<void>((done) => {
    if (!framed) return done()
    const paints = new PerformanceObserver((list) => {
      if (list.getEntriesByName('first-contentful-paint').length) done()
    })
    paints.observe({ type: 'paint', buffered: true })
    // Whatever happens, nobody should sit before a closed curtain.
    setTimeout(done, 5000)
  })
