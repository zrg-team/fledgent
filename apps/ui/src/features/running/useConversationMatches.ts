import { useEffect, useMemo, useRef, useState } from 'react'
import { terminal } from '../../services/api'
import type { Result, Source } from './searchMatches'

type Entry = Pick<Source, 'since' | 'revision'> & { message?: Result['message'] }
type Reply = {
  sources: Source[]
  text: string
  tools: boolean
  found: Map<string, Entry>
  failed: boolean
  done: boolean
}

const keyOf = (s: Source) => JSON.stringify([s.client, s.key, s.task])

/** One native read at a time across changes of query. Keep at most twenty excerpts per log. */
export function useConversationMatches(text: string, tools: boolean, sources: Source[]) {
  const [reply, setReply] = useState<Reply>()
  const last = useRef<Promise<void>>(Promise.resolve())
  const cache = useRef(new Map<string, Entry>())
  useEffect(() => {
    cache.current.clear()
    setReply(undefined)
  }, [text, tools])
  useEffect(() => {
    if (!text || !sources.length) return
    let left = false
    async function search() {
      if (left) return
      const known = cache.current
      const requests = new Map(sources.map((s) => [keyOf(s), s]))
      for (const key of known.keys()) if (!requests.has(key)) known.delete(key)
      let lastShown = 0,
        failed = false
      const publish = (done: boolean) =>
        setReply({ sources, text, tools, found: new Map(known), failed, done })
      for (const [request, source] of requests) {
        const { task, client, key, since, revision } = source
        const old = known.get(request)
        if (old && old.since === since && old.revision === revision) continue
        try {
          const { hits: rows, count } = await terminal.find({ client, key, task, text, tools })
          if (left) return
          const message = rows.length ? { text, count, hits: rows.slice(0, 20) } : undefined
          known.set(request, { since, revision, message })
          // Publish the first match promptly, then group updates for large projects.
          if (message && performance.now() - lastShown > 150 && requests.size > 1) {
            publish(false)
            lastShown = performance.now()
          }
        } catch {
          if (left) return
          failed = true
        }
      }
      publish(true)
    }
    const timer = window.setTimeout(() => {
      last.current = last.current.then(search)
    }, 180)
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [text, tools, sources])

  // Keep the same conversation selected while a new reply arrives or a different session changes
  // state. Never carry excerpts to another query, another log or a node that has disappeared.
  const current = reply?.text === text && reply.tools === tools ? reply : undefined
  const hits = useMemo(
    () =>
      current
        ? sources.flatMap((s): Result[] => {
            const message = current.found.get(keyOf(s))?.message
            return message ? [{ id: s.id, session: s.session, task: s.task, message }] : []
          })
        : [],
    [sources, current],
  )
  return {
    hits,
    // Background refreshes keep the existing preview in place. Only wait on unread logs.
    waiting:
      !!text &&
      !!sources.length &&
      (!current?.done ||
        (current.sources !== sources && sources.some((s) => !current.found.has(keyOf(s))))),
    failed: current?.failed,
  }
}
