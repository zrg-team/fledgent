import type { Hit, TerminalPage } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useRef, useState } from 'react'
import { useEvery } from '../../lib/useEvery'
import { terminal } from '../../services/api'
import { after, append, before, instead, nothing, type Part, type Source } from './source'

/** How often it asks for more: while it goes on, and when it has ended. */
const near = 1000
const far = 30000

/**
 * A part of a conversation, however long that is: its end at first, and then what comes before or
 * after it when the reader gets there. What is new comes by itself while the end is here.
 */
export function useConversation(
  { client, key, agent, task }: Source,
  {
    ended,
    visible,
    atEnd,
  }: {
    ended?: boolean
    visible: boolean
    /** Whether the reader is at the end, so that the start can be forgotten. */
    atEnd: () => boolean
  },
) {
  const [part, setPart] = useState<Part>(nothing),
    [ready, setReady] = useState(false),
    [problem, setProblem] = useState<Text>(''),
    /** The end is wanted again. */
    [anew, setAnew] = useState(0)
  const now = useRef(part),
    reading = useRef(false),
    jump = useRef(0)
  const put = (next: Part) => {
    now.current = next
    setPart(next)
  }
  const what = { client, key, agent, task }
  const pace = !visible || !part.live ? 0 : ended ? far : near
  useEvery(pace, [client, key, task, anew].join(), async (current) => {
    for (;;) {
      const { to: from, n } = now.current
      let page: TerminalPage
      try {
        page = await terminal.view({ ...what, from })
      } catch (e) {
        if (current()) setProblem(toText(e))
        return setReady(true)
      }
      if (!current() || !now.current.live || now.current.n !== n) return
      setProblem('')
      setReady(true)
      // Something else took the place of what was read before.
      if (page.from < from || !from) put(instead(now.current, page, true))
      else if (page.rows.length || page.to !== from) put(append(now.current, page, atEnd()))
      if (!page.more) return
    }
  })

  /** Reads what comes before or after, once at a time. */
  const more = useCallback(
    async (side: 'before' | 'after') => {
      if (reading.current) return
      reading.current = true
      try {
        for (;;) {
          const { start, end, live, n } = now.current
          if (side === 'before' ? !start : live) return
          const place = side === 'before' ? start : end
          const page = await terminal.view({ ...what, from: 0, at: { place, side } })
          if (now.current.n !== n) return
          put((side === 'before' ? before : after)(now.current, page))
          // A long picture has no rows. Then it goes on right away, as long as it gets anywhere.
          if (page.rows.length || (side === 'before' ? page.start >= start : page.end <= end)) return
        }
      } catch (e) {
        setProblem(toText(e))
      } finally {
        reading.current = false
      }
    },
    [client, key, agent, task],
  )
  /** Makes sure that the row of a search is here. */
  async function reach(hit?: Hit) {
    // A second click can land on a row already here before the first page has arrived.
    const mine = ++jump.current
    if (!hit) return
    const { place, kind, id } = hit
    if (now.current.rows.some((r) => r.id === id && r.kind === kind)) return
    try {
      const page = await terminal.view({ ...what, from: 0, at: { place, side: 'near' } })
      if (mine !== jump.current) return
      put(instead(now.current, page, false))
      setProblem('')
      setReady(true)
    } catch (e) {
      if (mine === jump.current) setProblem(toText(e))
    }
  }
  function end() {
    jump.current++
    if (now.current.live) return
    put({ ...now.current, live: true, to: 0 })
    setAnew((n) => n + 1)
  }
  return { part, ready, problem, more, reach, end }
}
