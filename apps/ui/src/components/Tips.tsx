import { useEffect, useRef } from 'react'

/** How long the pointer rests on a button before its name shows. */
const wait = 350
/** Along a row of buttons, the next names come at once. */
const row = 260

/**
 * The names of all buttons that show only an icon: `data-tip`. One element shows them, always inside
 * the window and above everything. With `data-side="right"` it stands beside the button, with
 * `data-side="top"` above it, and with `data-when="icon"` it only shows while the button has no
 * room for its name. Optional data-tip-group and data-tip-detail give an icon more context.
 */
export function Tips() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    let of: HTMLElement | null = null,
      timer = 0,
      seen = -row
    function hide() {
      clearTimeout(timer)
      if (el.dataset.on === 'true') seen = performance.now()
      el.dataset.on = 'false'
      of = null
    }
    function show() {
      const text = of?.dataset.tip
      // What it opened is there to read now.
      if (!of?.isConnected || !text || of.getAttribute('aria-expanded') === 'true') return hide()
      if (of.dataset.when === 'icon' && of.innerText.trim()) return hide()
      el.textContent = text
      if (of.dataset.tipGroup) el.dataset.group = of.dataset.tipGroup
      else delete el.dataset.group
      if (of.dataset.tipDetail) el.dataset.detail = of.dataset.tipDetail
      else delete el.dataset.detail
      const at = of.getBoundingClientRect(),
        w = el.offsetWidth,
        h = el.offsetHeight
      const beside = of.dataset.side === 'right',
        below = of.dataset.side !== 'top' && at.bottom + 7 + h < innerHeight - 6
      const x = beside ? at.right + 10 : at.left + (at.width - w) / 2,
        y = beside ? at.top + (at.height - h) / 2 : below ? at.bottom + 7 : at.top - h - 7
      el.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, x))) + 'px'
      el.style.top = Math.round(Math.max(6, Math.min(innerHeight - h - 6, y))) + 'px'
      el.dataset.from = beside ? 'left' : below ? 'top' : 'bottom'
      el.dataset.on = 'true'
    }
    function soon(next: HTMLElement) {
      hide()
      of = next
      const late = next.dataset.side === 'right' ? 100 : next.dataset.tipDetail ? 180 : wait
      timer = window.setTimeout(show, performance.now() - seen < row ? 0 : late)
    }
    const over = (e: PointerEvent) => {
      const next = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null
      if (next === of) return
      if (next && e.pointerType !== 'touch') soon(next)
      else hide()
    }
    const focus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches('[data-tip]:focus-visible')) soon(e.target)
    }
    const ends = ['pointerdown', 'focusout', 'keydown', 'scroll'] as const
    document.addEventListener('pointerover', over)
    document.addEventListener('focusin', focus)
    document.documentElement.addEventListener('mouseleave', hide)
    for (const what of ends) document.addEventListener(what, hide, { capture: true, passive: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', over)
      document.removeEventListener('focusin', focus)
      document.documentElement.removeEventListener('mouseleave', hide)
      for (const what of ends) document.removeEventListener(what, hide, { capture: true })
    }
  }, [])
  return <div className="tip" ref={box} aria-hidden="true" />
}
