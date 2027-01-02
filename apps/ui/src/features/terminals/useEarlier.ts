import type { SessionQuery, StoredSession } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soften } from '../../components/Soft'
import { useKept } from '../../lib/kept/kept'
import { useLocal } from '../../lib/useLocal'
import { storage } from '../../services/api'

/** The first answer holds this many. The next one is asked for when the reader gets near its end. */
const page = 60
/** Whoever reads on goes far, and one large answer costs less than many small ones. */
const further = 300
/** What has changed is among the newest, so this many are read again. The others stay as they are. */
const most = 500
/** Letters that are typed fast ask only once. */
const settle = 150

/** Which sessions, for the list and for what was said in them. */
export type Which = Pick<SessionQuery, 'agent' | 'member' | 'client' | 'after' | 'before'>
/** The same words for the same sessions, although it is a new object each time. */
export const nameOfWhich = (which: Which) =>
  JSON.stringify([which.agent, which.member, which.client, which.after, which.before])

/**
 * The sessions on the disk that match `text`, newest first, read again when `changed` does. Without
 * an agent they are those of all projects. The old ones stay until the new ones are here.
 */
export function useEarlier(which: Which, text: string, changed: string) {
  const [found, setFound] = useState<{ list: StoredSession[]; total: number; of: string }>(),
    [problem, fail] = useState<Text>('')
  const now = useRef(found),
    run = useRef(0),
    /** What the list was read for. */
    of = useRef(''),
    reading = useRef(false)
  const words = text.trim(),
    wanted = nameOfWhich(which) + words,
    all = wanted === nameOfWhich({ agent: which.agent })
  // Only the whole list is worth it. The next search is for something else.
  const { value: kept, keep } = useKept('sessions', all ? (which.agent ?? '') : undefined)
  const read = useCallback(
    async (from: number, count: number) => {
      const mine = run.current
      reading.current = true
      try {
        const about = { ...which, text: words || undefined, own: true, sort: 'new' } as const
        const answer = await storage.sessions({ ...about, from, count }),
          { list, total } = answer
        if (mine !== run.current) return
        const first = !now.current,
          old = of.current === wanted ? (now.current?.list ?? []) : []
        of.current = wanted
        now.current = {
          of: wanted,
          list: from ? [...old.slice(0, from), ...list] : withRest(list, old, total),
          total,
        }
        startTransition(() => {
          setFound(now.current)
          // Those of the last time are still there.
          if (first) soften()
        })
        if (!from) keep({ ...answer, list: list.slice(0, page) })
        fail('')
      } catch (e) {
        if (mine === run.current) fail(toText(e))
      } finally {
        if (mine === run.current) reading.current = false
      }
    },
    [wanted],
  )
  useEffect(() => {
    run.current++
    const seen = now.current?.list.length ?? 0
    const timer = window.setTimeout(
      () => void read(0, Math.min(most, Math.max(page, words ? 0 : seen))),
      now.current ? settle : 0,
    )
    return () => clearTimeout(timer)
  }, [read, changed])
  const more = useCallback(() => {
    const { list, total } = now.current ?? { list: [], total: 0 }
    if (of.current === wanted && list.length < total && !reading.current) void read(list.length, further)
  }, [read])
  const last = useMemo(() => kept && { ...kept, of: wanted }, [kept, wanted]),
    shown = found ?? last
  return {
    found: useLocal(shown),
    /** It is from the last time. What was over then can go on now. */
    old: !found && !!last,
    current: shown?.of === wanted,
    problem,
    more,
  }
}

/** The newest ones as they are now, and after them what was read before. The reader can be down there. */
function withRest(list: StoredSession[], old: StoredSession[], total: number) {
  const last = list.at(-1)
  if (!last || old.length <= list.length || list.length >= total) return list
  const ids = new Set(list.map((s) => s.id))
  const all = [...list, ...old.filter((s) => s.used <= last.used && !ids.has(s.id))]
  // With more than there are, some of them are gone.
  return all.length > total ? list : all
}
