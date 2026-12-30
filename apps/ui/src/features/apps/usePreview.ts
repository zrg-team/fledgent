import { useEffect, useRef, useState, type PointerEvent } from 'react'

const still = window.matchMedia('(prefers-reduced-motion: reduce)')
const place = 'fledgent-still-previews'

/** Whether the pictures of the apps may move. The system decides until the user does. */
export function useMotion() {
  const [on, set] = useState(() => {
    const saved = localStorage.getItem(place)
    return saved ? saved === 'no' : !still.matches
  })
  function flip() {
    localStorage.setItem(place, on ? 'yes' : 'no')
    set(!on)
  }
  return { on, flip }
}

/** Only the artwork is virtualized. The buttons keep their exact layout and tab order. */
type Frame = 'outside' | 'still' | 'playing'
type Paint = (frame: Frame) => void

/** One observer and one possible hover for the whole gallery. */
export function createPreviews() {
  const cards = new Map<Element, Paint>()
  const ready = new Set<Element>()
  let observer: IntersectionObserver | undefined
  let active: Element | undefined
  let pending: number | undefined

  function stop() {
    if (!active) return
    clearTimeout(pending)
    if (ready.has(active)) cards.get(active)?.('still')
    active = undefined
  }

  function watch(card: Element, paint: Paint) {
    if (!observer) {
      const root = card.closest('main')
      // Prepare the next page of art before a wheel or PageDown brings it on screen.
      const margin = Math.min(1080, Math.max(500, root?.clientHeight ?? window.innerHeight))
      observer = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            if (!cards.has(target)) continue
            if (isIntersecting) {
              ready.add(target)
              cards.get(target)?.('still')
            } else {
              ready.delete(target)
              if (target === active) stop()
              cards.get(target)?.('outside')
            }
          }
        },
        { root, rootMargin: margin + 'px 0px' },
      )
      root?.addEventListener('scroll', stop, { passive: true })
      window.addEventListener('blur', stop)
      document.addEventListener('visibilitychange', stop)
    }
    cards.set(card, paint)
    observer.observe(card)
    return () => {
      if (active === card) stop()
      ready.delete(card)
      cards.delete(card)
      observer?.unobserve(card)
      if (!cards.size) {
        observer?.root?.removeEventListener('scroll', stop)
        observer?.disconnect()
        observer = undefined
        window.removeEventListener('blur', stop)
        document.removeEventListener('visibilitychange', stop)
      }
    }
  }

  // Scrolling can fire pointerenter on a stationary pointer. Wait for actual movement
  // and skip cards the pointer only crosses on the way to another one.
  function hover(card: Element) {
    if (active === card) return
    stop()
    active = card
    pending = window.setTimeout(() => {
      if (ready.has(card) && card.matches(':hover')) cards.get(card)?.('playing')
      else active = undefined
    }, 65)
  }

  return { watch, hover, stop }
}

export function usePreview(previews: ReturnType<typeof createPreviews>, enabled: boolean) {
  const ref = useRef<HTMLButtonElement>(null)
  const [frame, paint] = useState<Frame>('outside')
  useEffect(() => previews.watch(ref.current!, paint), [previews])
  return {
    mounted: frame !== 'outside',
    playing: enabled && frame === 'playing',
    bind: {
      ref,
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        if (enabled && event.pointerType !== 'touch' && !event.buttons)
          previews.hover(event.currentTarget)
      },
      onPointerLeave: previews.stop,
      onPointerCancel: previews.stop,
    },
  }
}
