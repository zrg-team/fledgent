import { useEffect, useRef, useState } from 'react'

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

/** How long a picture shows what it can do. Longer than five seconds would need a stop button. */
const greeting = 4600

/** Plays once when the card comes into view, and again while the user is at it. */
export function usePreview(on: boolean, greets: boolean, delay: number) {
  const ref = useRef<HTMLButtonElement>(null),
    [moves, move] = useState(false),
    [near, setNear] = useState(false)
  useEffect(() => {
    if (!on || !greets) return move(false)
    let timer = 0
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        seen.disconnect()
        timer = window.setTimeout(() => {
          move(true)
          timer = window.setTimeout(() => move(false), greeting)
        }, delay)
      },
      { threshold: 0.5 },
    )
    seen.observe(ref.current!)
    return () => {
      seen.disconnect()
      clearTimeout(timer)
    }
  }, [on])
  return {
    playing: on && (moves || near),
    bind: {
      ref,
      onPointerEnter: () => setNear(true),
      onPointerLeave: () => setNear(false),
      // A click also moves the focus. Only the keyboard starts the picture with it.
      onFocus: () => setNear(ref.current!.matches(':focus-visible')),
      onBlur: () => setNear(false),
    },
  }
}
