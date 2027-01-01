import { useEffect } from 'react'
import { native, sayDrawn } from '../services/api'

const root = document.documentElement
/** There the window paints the frame of the app by itself, without a title bar. See `opening.rs`. */
export const framed = native && navigator.userAgent.includes('Windows')

/** The window shows no more than that until this page is drawn. */
export function waitInFrame() {
  if (native) root.dataset.opening = ''
}

/** The page comes out of that frame as a whole, once it knows what to show. */
export function useOpening(ready: boolean) {
  useEffect(() => {
    if (!('opening' in root.dataset)) return
    const open = () => {
      delete root.dataset.opening
      const curtain = hang()
      void reached()
        .then(sayDrawn)
        .catch(() => {})
        .then(() => lift(curtain))
    }
    if (ready) return open()
    // Just after the start of the computer, the first list can take a while.
    const late = setTimeout(open, 250)
    return () => clearTimeout(late)
  }, [ready])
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
