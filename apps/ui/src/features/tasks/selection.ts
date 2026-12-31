import { ref, type Handoff } from './model'
import type { Selection } from './SelectHandoff'
import { taskPath } from './store'
import type { Work } from './work'

const unique = (items: string[]) => [...new Set(items)]

// Keep the exact text the user selected for their first message, but merge
// the run reference into the latest file only after a successful launch.
export function selection(w: Work, note: Handoff, task?: string): Selection {
  const { notes, tasks } = w
  return {
    note,
    usedBy(id, client) {
      const current = notes.get(note.name) ?? note
      const linked = tasks.get(task)
      const path = linked && taskPath(tasks, linked)
      notes.put(
        {
          ...current,
          tasks: path ? unique([...current.tasks, path]) : current.tasks,
          used: unique([...current.used, ref({ id, client })]),
        },
        true,
      )
    },
  }
}
