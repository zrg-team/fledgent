import type { StoredSession } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocal } from '../../lib/useLocal'
import { storage } from '../../services/api'

/** One answer holds this many. The next one is asked for when the reader gets near its end. */
const page = 60
const most = 500
/** Letters that are typed fast ask only once. */
const settle = 150

/**
 * The sessions of a project on the disk that match `text`, newest first, read again when `changed`
 * does. Without an agent nothing is read.
 */
export function useEarlier(agent: string | undefined, text: string, changed: string) {
  const [found, setFound] = useState<{ list: StoredSession[]; total: number }>(),
    [problem, fail] = useState<Text>('')
  const now = useRef(found),
    run = useRef(0),
    reading = useRef(false)
  const words = text.trim()
  const read = useCallback(
    async (from: number, count: number) => {
      const mine = run.current
      reading.current = true
      try {
        const about = { agent, text: words || undefined, own: true, sort: 'new' } as const
        const { list, total } = await storage.sessions({ ...about, from, count })
        if (mine !== run.current) return
        const before = from ? (now.current?.list.slice(0, from) ?? []) : []
        now.current = { list: [...before, ...list], total }
        setFound(now.current)
        fail('')
      } catch (e) {
        if (mine === run.current) fail(toText(e))
      } finally {
        if (mine === run.current) reading.current = false
      }
    },
    [agent, words],
  )
  useEffect(() => {
    run.current++
    if (!agent) return
    const seen = now.current?.list.length ?? 0
    const timer = window.setTimeout(
      () => void read(0, Math.min(most, Math.max(page, words ? 0 : seen))),
      now.current ? settle : 0,
    )
    return () => clearTimeout(timer)
  }, [read, changed])
  const more = useCallback(() => {
    const { list, total } = now.current ?? { list: [], total: 0 }
    if (list.length < total && !reading.current) void read(list.length, page)
  }, [read])
  return { found: useLocal(found), problem, more }
}
