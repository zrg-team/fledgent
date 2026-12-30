import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { calm } from './calm'

const takes = 600

/** A number that runs to its new value instead of jumping there. */
export function Count({ of }: { of: number }) {
  const { fmt } = useI18n()
  const [shown, show] = useState(of),
    now = useRef(of)
  now.current = shown
  useEffect(() => {
    const from = now.current
    if (from === of) return
    if (calm()) return show(of)
    const began = performance.now()
    let frame = 0
    const step = (at: number) => {
      const part = Math.min(1, (at - began) / takes)
      show(Math.round(from + (of - from) * (1 - (1 - part) ** 3)))
      if (part < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [of])
  return fmt.number(shown)
}
