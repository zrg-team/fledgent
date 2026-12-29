import { useEffect, useRef, useState } from 'react'

/** With less room than this the panel is always collapsed, so there is nothing to choose. */
const narrow = window.matchMedia('(max-width: 1060px)')

/**
 * Whether the side panel shows only its icons. The tabs of a project need the room (`wide`), so opening
 * one collapses the panel. The pages of the main menu all keep what the user chose there, so nothing
 * moves from one to the next. Ctrl B turns it over.
 */
export function useSidePanel(wide: boolean) {
  const [onMain, setOnMain] = useState(false),
    [onWide, setOnWide] = useState(true),
    [tight, setTight] = useState(narrow.matches)
  useEffect(() => {
    const change = () => setTight(narrow.matches)
    narrow.addEventListener('change', change)
    return () => narrow.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    if (!wide) setOnWide(true)
  }, [wide])
  const chosen = wide ? onWide : onMain
  const toggle = tight ? undefined : () => (wide ? setOnWide : setOnMain)(!chosen)
  const latest = useRef(toggle)
  latest.current = toggle
  useEffect(() => {
    // A terminal keeps the keys that its client uses, so they do not arrive here.
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key !== 'b') return
      if (!latest.current || document.querySelector('dialog[open]')) return
      e.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  return {
    collapsed: tight || chosen,
    /** Absent while the window is too narrow for the full panel. */
    toggle,
  }
}
