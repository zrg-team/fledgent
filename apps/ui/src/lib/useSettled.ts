import { useEffect, useState } from 'react'

/** Whether a value has stayed the same for so many milliseconds. For work that is not worth it before. */
export function useSettled(value: string, after: number) {
  const [settled, settle] = useState<string>()
  useEffect(() => {
    const timer = window.setTimeout(() => settle(value), after)
    return () => clearTimeout(timer)
  }, [value, after])
  return settled === value
}
