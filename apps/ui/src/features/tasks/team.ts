import { useMemo } from 'react'
import { dialog } from './dialog'
import { useTaskLocation } from './location'
import { blank, completed } from './model'
import { assignMembers, renameMember, type Assignment } from './owners'
import { nextTaskName, useFiles } from './store'

/** Share the board writer with Tasks, without fetching every conversation or handoff for the Team page. */
export function useTeamTasks(id: string) {
  const location = useTaskLocation(id)
  const tasks = useFiles(id, 'tasks')
  const off = location?.mode === 'off'
  const ready = !off && tasks.loaded && !tasks.error
  const open = useMemo(
    () => tasks.items.filter((t) => !completed(t, tasks.columns)),
    [tasks.items, tasks.columns],
  )
  return {
    ready,
    off,
    error: tasks.error,
    retry: tasks.retry,
    all: tasks.items,
    columns: tasks.columns,
    open,
    assign: (rows: Assignment[]) => assignMembers(tasks, ready ? rows : []),
    rename: (name: string, next?: string) => renameMember(tasks, name, next),
    create(title: string, member?: string, description = '') {
      if (!ready || !title.trim()) return
      const task = {
        ...blank(nextTaskName(tasks)),
        title: title.trim(),
        description,
        owners: member ? [member] : [],
      }
      tasks.put(task, true)
      return task
    },
    launch(task: string) {
      if (ready && tasks.get(task)) dialog({ id, view: 'launch', task })
    },
  }
}
