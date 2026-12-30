import { useEffect, useMemo, useRef, useState } from 'react'
import type { StoredSession, ViewRow } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { storage, terminal } from '../../services/api'
import { useVisible } from '../../lib/useVisible'
import { moodOf } from '../terminals/model'
import {
  external,
  previous,
  runOf,
  reference,
  sameRun,
  sameSession,
  stable,
  replaceSummary,
  summary,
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
export function resolve(sources: Source[], run: Run) {
  return sources.find((x) => sameRun(x, run)) ?? sources.find((x) => sameSession(x, run))
}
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
  // A saved session may have compacted while the app was closed.
  useEffect(() => {
    let cancelled = false
    async function check() {
      for (const saved of history) {
        if (cancelled) return
        const r = previous(saved)
        const note = notes.get(stable(r))
        if (!note || saved.runs || saved.used <= note.saved) continue
        const rows = await transcript(r, note.sequence, () => cancelled).catch(() => [])
        const latest = notes.get(note.name)
        const newer = latest && replaceSummary(latest, r, rows, Date.now())
        if (!cancelled && newer) notes.put(newer, true)
      }
    }
    if (notes.loaded) void check()
    return () => {
      cancelled = true
    }
  }, [history, notes, notes.loaded])
  // A terminal can appear before its client publishes the resume key.
  useEffect(() => {
    for (const task of tasks.items) {
      let changed = false
      const runs = task.runs.map((r) => {
        const live = !r.key && sources.find((s) => sameRun(r, s))
        if (!live || !live.key) return r
        changed = true
        return reference(live)
      })
      if (changed) tasks.put({ ...task, runs })
    }
  }, [sources, tasks, tasks.items])
  return { ctx, id, tasks, notes, location, sources, historyError }
}
export type Work = ReturnType<typeof useWork>
export const working = (w: Work, t: Task) => t.runs.filter((r) => active(resolve(w.sources, r)))

// The session index briefly caches its last-used timestamps. If a compact landed
// since that snapshot, check just the latest page of each visible saved session.
export function useVisibleNote({ notes }: Work, name: string, saved?: StoredSession) {
  const row = useRef<HTMLElement>(null)
  const visible = useVisible(row)
  useEffect(() => {
    const note = notes.get(name)
    if (!visible || !saved || saved.runs || !note || saved.used > note.saved) return
    let cancelled = false
    void terminal.view({ client: saved.client, key: saved.key, from: 0 }).then(
      ({ rows }) => {
        if (cancelled) return
        const latest = notes.get(name)
        const newer = latest && replaceSummary(latest, previous(saved), rows, Date.now())
        if (newer) notes.put(newer, true)
      },
      () => {}, // An unreadable transcript leaves the saved handoff intact.
    )
    return () => {
      cancelled = true
    }
  }, [visible, notes, name, saved])
  return row
}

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
export function useLatestNotes(ctx: Ctx, id: string) {
  const notes = useFiles(id, 'handoffs')
  const list = ctx.terminals.list,
    outside = ctx.outside.list
  const sessions = useRef<Run[]>([])
  sessions.current = [
    ...list.filter((x) => x.agent === id && !x.ended && !x.run && x.resume).map(runOf),
    ...outside.filter((x) => x.agent === id && !x.copy).map(external),
  ]
  useEffect(() => {
    if (!notes.items.length) return
    let stopped = false,
      busy = false
    // Use the same incremental cursor as the conversation viewer. Do not
    // reread an entire transcript on every tick or scan closed terminals.
    const cursors = new Map<string, number>()
    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      try {
        for (const r of sessions.current) {
          if (stopped) break
          const key = stable(r)
          if (!r.key || !notes.get(key)) continue
          let from = cursors.get(key) ?? 0
          for (;;) {
            const page = await terminal
              .view({ client: r.client, key: r.key, from })
              .catch(() => undefined)
            if (stopped || !page) break
            const h = notes.get(key)
            const newer = h && replaceSummary(h, r, page.rows, Date.now())
            if (newer) notes.put(newer, true)
            cursors.set(key, page.to)
            if (!page.more || page.to <= from) break
            from = page.to
          }
        }
      } finally {
        busy = false
      }
    }
    void refresh()
    const timer = setInterval(refresh, 12000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [notes, notes.items.length])
}
