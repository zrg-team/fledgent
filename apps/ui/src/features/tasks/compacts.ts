import { useEffect, useMemo, useReducer, useRef } from 'react'
import { Resume } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { terminal } from '../../services/api'
import {
  belongsToTask,
  compactNote,
  external,
  replaceSummary,
  resolve,
  runOf,
  stable,
  type Handoff,
  type Run,
  type Source,
  type Task,
} from './model'
import { taskPath, useFiles, type Folder } from './store'
import { active, type Work } from './work'

type Cursor = { to: number; preview?: Handoff }

// A preview lives only while this surface is mounted. It never enters the
// folder's write queue. Already saved handoffs still follow newer compacts.
function useCompacts(notes: Folder<'handoffs'>, runs: Source[], watchAll = false) {
  const cursors = useMemo(() => new Map<string, Cursor>(), [notes])
  const [, redraw] = useReducer((n) => n + 1, 0)
  const sessions = new Map<string, Source>()
  for (const r of runs) {
    if (!r.key || !Resume.safeParse(r.key).success) continue
    const name = stable(r)
    if (!sessions.has(name) || active(r)) sessions.set(name, r)
  }
  const current = useRef(sessions)
  current.current = sessions
  // Changes to titles or activity must not restart a scan of a long library.
  const keys = [...sessions.keys()].sort().join('|')
  useEffect(() => {
    if (!keys || !notes.loaded) return
    let stopped = false,
      busy = false
    async function check(first = false) {
      if (busy || document.hidden) return
      busy = true
      try {
        const list = [...current.current].filter(
          ([name, r]) => first || watchAll || active(r) || !cursors.has(name),
        )
        for (let i = 0; i < list.length && !stopped; i += 32) {
          const batch = list.slice(i, i + 32)
          const pages = await terminal
            .compacts(
              batch.map(([name, r]) => ({
                client: r.client,
                key: r.key!,
                from: cursors.get(name)?.to ?? 0,
              })),
            )
            .catch(() => [])
          if (stopped) return
          let changed = false
          pages.forEach((page, j) => {
            if (!page) return
            const [name, r] = batch[j]
            const cursor = cursors.get(name) ?? { to: 0 }
            cursor.to = page.to
            cursors.set(name, cursor)
            const row = page.row
            if (!row || row.place < (cursor.preview?.sequence ?? 0)) return
            const saved = notes.get(name)
            if (saved) {
              const next = replaceSummary(saved, r, [row], Date.now())
              if (next) notes.put(next, true)
            } else {
              cursor.preview = compactNote(r, row)
              changed = true
            }
          })
          if (changed) redraw()
        }
      } finally {
        busy = false
      }
    }
    void check(true)
    const update = () => void check()
    const timer = window.setInterval(update, 12000)
    document.addEventListener('visibilitychange', update)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [notes, notes.loaded, cursors, keys, watchAll])
  return { sessions, cursors }
}

/** Read only the sessions relevant to this view, including ended and external runs. */
export function useSessionNotes(w: Work, forView?: Task | Run | 'library') {
  const { notes, tasks, sources } = w
  const task = typeof forView === 'object' && 'runs' in forView ? forView : undefined
  const path = task && taskPath(tasks, task)
  const saved = task && path ? notes.items.filter((h) => belongsToTask(h, task, path)) : notes.items
  const runs =
    forView === 'library'
      ? sources
      : !forView
        ? []
        : 'runs' in forView
          ? [...forView.runs, ...saved.map((h) => h.run)].flatMap((r) => resolve(sources, r) ?? [])
          : [resolve(sources, forView) ?? forView]
  const { sessions, cursors } = useCompacts(notes, runs, forView !== 'library')
  const previews: Handoff[] = []
  for (const name of sessions.keys()) {
    const preview = cursors.get(name)?.preview
    if (preview && !notes.get(name) && !notes.invalid.includes(name)) previews.push(preview)
  }
  return [...previews, ...saved]
}

// Keep the existing background refresh for sessions with a private file.
export function useLatestNotes(ctx: Ctx, id: string) {
  const notes = useFiles(id, 'handoffs')
  const sessions = [
    ...ctx.terminals.list.filter((x) => x.agent === id && !x.ended && !x.run && x.resume).map(runOf),
    ...ctx.outside.list.filter((x) => x.agent === id && !x.copy).map(external),
  ]
  useCompacts(
    notes,
    sessions.filter((r) => notes.get(stable(r))),
    true,
  )
}
