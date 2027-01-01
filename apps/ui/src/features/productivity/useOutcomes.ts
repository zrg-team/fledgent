import { useEffect, useState } from 'react'
import { useSame } from '../../lib/useSteady'
import { taskFiles } from '../tasks/store'
import { readOutcomes } from './board'
import type { Outcome } from './outcomes'

type Report = { rows: Outcome[]; unread: string[]; enabled: number }

// Opening the overview needs no boards. Reuse the compact result until the
// scope changes, the user refreshes, or the page closes.
export function useOutcomes(ids: string[], active: boolean) {
  const projects = useSame(ids)
  const [loaded, set] = useState<{ projects: readonly string[]; report: Report }>()
  const report = loaded?.projects === projects ? loaded.report : undefined
  useEffect(() => {
    if (!active || report) return
    let stopped = false
    async function read() {
      const next: Report = { rows: [], unread: [], enabled: 0 }
      for (const id of projects) {
        if (stopped) return
        try {
          const files = await taskFiles(id)
          if (stopped) return
          if (!files) continue
          const board = await readOutcomes(id, files, () => stopped)
          if (!board || stopped) return
          if (board.invalid) next.unread.push(id)
          next.enabled++
          for (const row of board.rows) next.rows.push(row)
        } catch {
          next.unread.push(id)
        }
      }
      if (!stopped) set({ projects, report: next })
    }
    void read()
    return () => {
      stopped = true
    }
  }, [projects, active, report])
  return { report, reload: () => set(undefined) }
}
