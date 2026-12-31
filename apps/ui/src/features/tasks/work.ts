import { useEffect, useMemo, useState } from 'react'
import type { StoredSession, ViewRow } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useLocal } from '../../lib/useLocal'
import { terminal } from '../../services/api'
import { allStored } from '../terminals/allStored'
import { moodOf } from '../terminals/model'
import { useTeam } from '../team/store'
import {
  external,
  previous,
  recent,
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
export { dialog, close, useDialog, type Dialog } from './dialog'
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
  const team = useTeam(id)
  const byName = useMemo(() => new Map(team.members.map((m) => [m.name.toLowerCase(), m])), [team.members])
  const tasks = useFiles(id, 'tasks'),
    notes = useFiles(id, 'handoffs'),
    location = useTaskLocation(id)
  const [found, set] = useState<StoredSession[]>()
  const history = useLocal(found)
  const [historyError, error] = useState(false)
  useEffect(() => {
    let cancelled = false
    void allStored({ agent: id }, () => cancelled)
      .then((all) => {
        if (!cancelled) set(all)
      })
      .catch(() => error(true))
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
    for (const x of history ?? []) {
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
  const historyLoading = !history && !historyError
  return { ctx, id, tasks, notes, location, sources, historyError, historyLoading, team, byName }
}
export type Work = ReturnType<typeof useWork>
export const working = (w: Work, t: Task) => t.runs.filter((r) => active(resolve(w.sources, r)))

// Older pages can contain the last compact. Retain only that and the most recent
// messages, even for sessions with many pages of tool output.
export async function transcript(r: Run, covered = 0, stopped = () => false) {
  if (!r.key) return []
  const query = { client: r.client, key: r.key, from: 0 }
  let page = await terminal.view(query)
  let messages: ViewRow[] = []
  while (!stopped()) {
    messages = recent([...page.rows, ...messages])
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
