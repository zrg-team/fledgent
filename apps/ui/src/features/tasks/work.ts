import { useEffect, useMemo, useState } from 'react'
import type { StoredSession, ViewRow } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { storage, terminal } from '../../services/api'
import { moodOf } from '../terminals/model'
import {
  external,
  previous,
  runOf,
  reference,
  resolve,
  stable,
  summary,
  withSessionKeys,
  type Run,
  type Source,
  type Task,
} from './model'
import { useTaskLocation } from './location'
import { useFiles } from './store'

import { close } from './dialog'
export { dialog, close, useDialog } from './dialog'
export function status(s?: Source) {
  if (s?.terminal) return moodOf(s.terminal)
  return s?.outside?.state ?? (s?.stored?.runs ? 'open' : 'ended')
}
export const active = (s?: Source) =>
  !!s && !!(s.terminal ? !s.terminal.ended : s.outside || s.stored?.runs)
export { resolve }
export function openSource(ctx: Ctx, s?: Source) {
  if (!s) return
  close()
  if (s.terminal) ctx.openTerminal(s.terminal.id)
  else if (s.outside) ctx.lookAt(s.outside)
  else if (s.stored) ctx.openStored(s.stored, s.stored.agent)
}
export function useWork(ctx: Ctx, id: string) {
  const tasks = useFiles(id, 'tasks'),
    notes = useFiles(id, 'handoffs'),
    location = useTaskLocation(id)
  const [history, set] = useState<StoredSession[]>([])
  const [historyError, error] = useState(false)
  useEffect(() => {
    let cancelled = false
    async function read() {
      const all: StoredSession[] = []
      for (;;) {
        const page = await storage.sessions({
          agent: id,
          count: 500,
          from: all.length,
          own: true,
          sort: 'new',
        })
        if (cancelled) return
        all.push(...page.list)
        if (!page.list.length || all.length >= page.total) break
      }
      set(all)
    }
    void read().catch(() => error(true))
    return () => {
      cancelled = true
    }
  }, [id])
  const sources = useMemo(() => {
    const all: Source[] = ctx.terminals.list
      .filter((x) => x.agent === id && !x.run)
      .map((x) => ({ ...runOf(x), terminal: x }))
    const seen = new Set(all.map(stable))
    for (const x of ctx.outside.list)
      if (x.agent === id && !x.copy) {
        const run = external(x)
        if (!seen.has(stable(run))) all.push({ ...run, outside: x })
        seen.add(stable(run))
      }
    for (const x of history) {
      const run = previous(x)
      if (!seen.has(stable(run))) all.push({ ...run, stored: x })
    }
    return all
  }, [id, history, ctx.terminals.list, ctx.outside.list])
  // A terminal can appear before its client publishes the resume key.
  useEffect(() => {
    for (const task of tasks.items) {
      let changed = false
      const runs = task.runs.map((r) => {
        const live = !r.key && resolve(sources, r)
        if (!live || !live.key) return r
        changed = true
        return reference(live)
      })
      if (changed) tasks.put(withSessionKeys(task, runs))
    }
  }, [sources, tasks, tasks.items])
  return { ctx, id, tasks, notes, location, sources, historyError }
}
export type Work = ReturnType<typeof useWork>
export const working = (w: Work, t: Task) => t.runs.filter((r) => active(resolve(w.sources, r)))

// Older pages can contain the last compact. Retain only that and the last four
// messages, even for sessions with many pages of tool output.
export async function transcript(r: Run, covered = 0, stopped = () => false) {
  if (!r.key) return []
  const query = { client: r.client, key: r.key, from: 0 }
  let page = await terminal.view(query)
  let messages: ViewRow[] = []
  while (!stopped()) {
    messages = [...page.rows.filter((x) => x.kind === 'ask' || x.kind === 'say'), ...messages].slice(-4)
    const compact = summary(page.rows)
    if (compact) {
      const row = page.rows.find(
        (x) => x.kind === 'compact' && x.place + 1 === compact.sequence && x.summary,
      )
      if (row) return [row, ...messages]
    }
    if (page.start <= covered) break
    const place = page.start
    page = await terminal.view({ ...query, at: { side: 'before', place } })
    if (page.start >= place) break
  }
  return messages
}
