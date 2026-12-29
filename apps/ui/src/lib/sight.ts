/**
 * Whether nobody can see the page. The browser knows it for a minimized window. When other windows lie
 * over all of it, the app's window says so with the event `covered`, see `sight.rs`. Then the page stands
 * still like a hidden one, but stays drawn, so nothing flashes when it comes to light again.
 */
let covered = false
export const unseen = () => document.hidden || covered

/** Goes on at once, or as soon as somebody can see the page again. */
export const untilSeen = () =>
  new Promise<void>((done) => {
    function look() {
      if (unseen()) return
      document.removeEventListener('visibilitychange', look)
      done()
    }
    document.addEventListener('visibilitychange', look)
    look()
  })

/** Everybody who waits for the page to be seen listens for one event, whatever the reason was. */
function cover(on: boolean) {
  if (on === covered) return
  covered = on
  document.dispatchEvent(new Event('visibilitychange'))
}

export function watchSight() {
  addEventListener('covered', (event) => cover((event as CustomEvent<boolean>).detail))
  // Through some windows you can look, and the app can not know. Whoever comes here with the pointer or
  // the keyboard sees the page.
  addEventListener('focus', () => cover(false))
  document.documentElement.addEventListener('pointerenter', () => cover(false))
}
