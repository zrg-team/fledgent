import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { above, opens } from '../lib/above'

/**
 * Something that opens at a button and lies above the page, always inside the window. A click outside,
 * Escape, or a focus elsewhere closes it, and the button gets the focus back.
 */
export function Popover({
  at,
  close,
  label,
  align = 'left',
  name = '',
  role = 'dialog',
  children,
}: {
  /** The button that opened it. */
  at: RefObject<HTMLElement | null>
  close: () => void
  label: string
  /** The side of the button that it lines up with. `beside` puts it to the right of the button. */
  align?: 'left' | 'right' | 'beside'
  name?: string
  role?: 'dialog' | 'menu' | 'listbox'
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null),
    leave = useRef(close)
  leave.current = close
  useLayoutEffect(() => {
    const el = box.current!
    opens(el, at.current)
    const place = () => {
      const button = at.current?.getBoundingClientRect()
      if (!button) return
      const w = el.offsetWidth,
        h = el.offsetHeight
      let x =
          align === 'right' ? button.right - w : align === 'beside' ? button.right + 10 : button.left,
        y = align === 'beside' ? button.bottom - h : button.bottom + 6
      const up = align !== 'beside' && y + h > innerHeight - 8 && button.top > innerHeight / 2
      if (up) y = button.top - h - 6
      x = Math.max(8, Math.min(innerWidth - w - 8, x))
      y = Math.max(8, Math.min(innerHeight - h - 8, y))
      el.style.left = x + 'px'
      el.style.top = y + 'px'
      const side = align === 'right' ? 'right' : 'left'
      el.style.setProperty('--from', side + ' ' + (up || align === 'beside' ? 'bottom' : 'top'))
    }
    place()
    const sizes = new ResizeObserver(place)
    sizes.observe(el)
    window.addEventListener('resize', place)
    return () => {
      sizes.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [align])
  // What was chosen in it closes it, too. The keyboard then goes on from the button.
  useLayoutEffect(() => {
    const el = box.current!
    return () => {
      if (el.contains(document.activeElement)) at.current?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const el = box.current!
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
    const inside = (e: Event) =>
      el.contains(e.target as Node) || !!at.current?.contains(e.target as Node)
    const outside = (e: Event) => {
      if (!inside(e)) leave.current()
    }
    // Close the popover first. Only the next Escape leaves the page.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      leave.current()
      at.current?.focus()
    }
    // A click into a frame is not seen here. It only takes the focus along.
    const framed = () =>
      setTimeout(() => document.activeElement instanceof HTMLIFrameElement && leave.current())
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', framed)
    return () => {
      window.removeEventListener('blur', framed)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', key, true)
    }
  }, [])
  /** Arrow keys move through a list of actions. */
  function move(e: React.KeyboardEvent<HTMLDivElement>) {
    if (role === 'dialog') return
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const now = all.indexOf(document.activeElement as HTMLElement)
    const to = { ArrowDown: now + 1, ArrowUp: now < 0 ? -1 : now - 1, Home: 0, End: all.length - 1 }[
      e.key
    ]
    if (to === undefined || !all.length) return
    e.preventDefault()
    all[(to + all.length) % all.length].focus()
  }
  return createPortal(
    <div
      className={'pop popAt ' + (role === 'dialog' ? '' : 'menu ') + name}
      ref={box}
      role={role}
      aria-label={label}
      tabIndex={-1}
      onKeyDown={move}
    >
      {children}
    </div>,
    above(),
  )
}
