import { useEffect } from 'react'
import { inField } from './fields'

/** Escape closes the details first. Only the next one leaves the page. */
export function useCloseKey(close: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || inField(e) || document.querySelector('dialog[open], .popAt')) return
      // The client in an embedded terminal handles its own Escape key.
      if (e.target instanceof Element && e.target.closest('.xterm')) return
      // What else is open listens at the same place, and waits for the next one.
      e.stopImmediatePropagation()
      close()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [close])
}
