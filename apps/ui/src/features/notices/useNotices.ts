import { useEffect, useRef, useState } from 'react'
import { useSteady } from '../../lib/useSteady'
import type { Notice } from './model'

const most = 30
/** How long a message stays in view. The list keeps it. */
const stays = { short: 3100, done: 6000, failed: 10000 }

type New = Omit<Notice, 'key' | 'at' | 'stays'>

/** The messages of this window: a list, and the newest one, which is in view for a moment. */
export function useNotices() {
  const [list, set] = useState<Notice[]>([]),
    [latest, show] = useState<Notice>()
  const timer = useRef(0),
    last = useRef(0),
    /** What is left of the time of the newest one, and since when that runs. */
    left = useRef({ ms: 0, since: 0 })
  useEffect(() => () => clearTimeout(timer.current), [])

  function hide() {
    clearTimeout(timer.current)
    show(undefined)
  }
  function run(ms: number) {
    clearTimeout(timer.current)
    left.current = { ms, since: Date.now() }
    timer.current = window.setTimeout(() => show(undefined), ms)
  }
  /** Nothing goes away while it is read. */
  function hold(on: boolean) {
    const { ms, since } = left.current
    if (!on) return run(ms)
    clearTimeout(timer.current)
    left.current.ms = Math.max(0, ms - (Date.now() - since))
  }
  /** Shows a message that nobody needs later, such as "Copied". */
  function flash(notice: New) {
    const time = notice.failed ? stays.failed : notice.unread || notice.undo ? stays.done : stays.short
    const next = { ...notice, key: ++last.current, at: Date.now(), stays: time }
    show(next)
    run(time)
    return next
  }
  /** `quiet` shows nothing now, because the user sees the result already. */
  function add(notice: New, quiet = false) {
    const next = quiet
      ? { ...notice, unread: false, key: ++last.current, at: Date.now() }
      : flash(notice)
    set((all) => {
      const old = next.topic ? all.filter((n) => n.topic !== next.topic) : all,
        [first] = old
      // Ten switches in a row are one line, not ten.
      const again = first && !next.unread && first.id === next.id && first.op === next.op
      return [next, ...(again && !first.unread && !first.failed ? old.slice(1) : old)].slice(0, most)
    })
  }
  return useSteady({
    list,
    latest,
    hide,
    hold,
    flash,
    add,
    read: () => set((old) => old.map((n) => (n.unread ? { ...n, unread: false } : n))),
    clear: () => set([]),
    /** Takes away the messages about a project that was deleted. They would lead to another one. */
    forget(id: string) {
      set((all) => all.filter((n) => n.id !== id))
      show((now) => (now?.id === id ? undefined : now))
    },
    /** Takes a message away that no longer applies. */
    drop(topic: string) {
      set((all) => all.filter((n) => n.topic !== topic))
      show((now) => (now?.topic === topic ? undefined : now))
    },
  })
}
export type Notices = ReturnType<typeof useNotices>
