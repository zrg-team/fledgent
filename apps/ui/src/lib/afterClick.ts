import { useLayoutEffect, useState } from 'react'

/**
 * Runs when the click that is going on is over, or at once when there is none. A field is left as soon as
 * the button goes down. If the page got shorter then, the button would come up over something else, and
 * the click would be lost.
 */
export function afterClick(run: () => unknown) {
  if (!document.querySelector(':active')) return void run()
  const ends = ['pointerup', 'pointercancel'] as const
  const over = () => {
    for (const end of ends) window.removeEventListener(end, over, true)
    setTimeout(run)
  }
  for (const end of ends) window.addEventListener(end, over, true)
}

/** The same value, but it never changes in the middle of a click. For a list that can get shorter then. */
export function useStill<T>(value: T) {
  const [shown, show] = useState({ value })
  useLayoutEffect(() => {
    let newest = true
    afterClick(() => newest && show({ value }))
    return () => void (newest = false)
  }, [value])
  return shown.value
}
