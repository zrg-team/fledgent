import { useEffect, type RefObject } from 'react'
import { belongs, hasPopover } from './above'

/**
 * Closes a popover on a click or a focus outside of `box`, and on Escape. `box` also holds the
 * button that opens it. That is its first button, and gets the focus back.
 */
export function useDismiss(box: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const leave = (e: Event) => {
      if (!box.current || !belongs(box.current, e.target as Node)) close()
    }
    // Close the popover first. Only the next Escape leaves the page.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (box.current && hasPopover(box.current))) return
      e.stopPropagation()
      close()
      box.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', leave)
    document.addEventListener('focusin', leave)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', leave)
      document.removeEventListener('focusin', leave)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
}
