import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { above } from '../lib/above'

/** The open ones, the newest last. Only that one can be used. */
const open: HTMLElement[] = []
/** What lies below. The window bar is not in the list: a window can always be moved and closed. */
const below = '.sidePanel, .stage'

function settle() {
  document.querySelectorAll<HTMLElement>(below).forEach((e) => (e.inert = !!open.length))
  open.forEach((e, i) => {
    e.inert = i < open.length - 1
    e.toggleAttribute('data-away', !!open[i + 1]?.dataset.instead)
  })
}
/** Escape closes the open list of a field first. */
const inList = (e: KeyboardEvent) => {
  const at = e.target instanceof Element && e.target.closest('select')
  return !!at && CSS.supports('selector(:open)') && at.matches(':open')
}
/** The one that is just leaving. What opens in the same moment takes its place, so nothing moves. */
let leaving: { back: Element | null } | undefined
/** What gets the focus first: a text field, or the dialog itself. Its close button would invite to leave. */
const start =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [readonly], :disabled), textarea:not(:disabled)'

/**
 * A dialog over the whole window. It is not a modal dialog of the browser, because that would also
 * block the window bar.
 */
export function Layer({
  close,
  label,
  name = '',
  light = false,
  instead = false,
  children,
}: {
  close: () => void
  label: string
  /** A class for what only this dialog has. */
  name?: string
  /** A click beside it closes it, because nothing in it can get lost. */
  light?: boolean
  /** The dialog that it was opened from makes room for it, and comes back when it closes. */
  instead?: boolean
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null),
    leave = useRef(close),
    // The focus goes back there.
    [before] = useState(() => ({ back: document.activeElement }))
  leave.current = close
  useLayoutEffect(() => {
    if (leaving) before.back = leaving.back
    if (leaving || (instead && open.length)) box.current!.dataset.follows = ''
    return () => {
      leaving ??= before
      queueMicrotask(() => (leaving = undefined))
    }
  }, [])
  useEffect(() => {
    const el = box.current!,
      dialog = el.querySelector('dialog')!
    open.push(el)
    settle()
    if (!el.contains(document.activeElement))
      (dialog.querySelector<HTMLElement>(start) ?? dialog).focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open.at(-1) === el && !inList(e)) leave.current()
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      open.splice(open.indexOf(el), 1)
      settle()
      const { back } = before
      // Something else can have it by now, like the dialog that took the place of this one.
      if (document.activeElement === document.body && back instanceof HTMLElement && back.isConnected)
        back.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <div
      className="veil"
      ref={box}
      data-light={light || undefined}
      data-instead={instead || undefined}
      onPointerDown={(e) => {
        if (light && e.target === e.currentTarget) close()
      }}
    >
      <dialog open aria-modal="true" aria-label={label} tabIndex={-1} className={name}>
        {children}
      </dialog>
    </div>,
    above(),
  )
}
