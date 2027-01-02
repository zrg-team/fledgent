import { useMemo, useState } from 'react'
import type { Run } from '../overview/model'
import { useTaskLocation } from '../tasks/location'
import { useFiles } from '../tasks/store'
import { taskIndex, workload } from './work'

export function useClientWork(id: string, runs?: Run[]) {
  const [failed, fail] = useState(false)
  const location = useTaskLocation(id, fail)
  const tasks = useFiles(id, 'tasks')
  const index = useMemo(() => taskIndex(tasks.items), [tasks.items])
  const counts = useMemo(() => workload(index, runs ?? []), [index, runs])
  const status =
    location?.mode === 'off'
      ? 'off'
      : tasks.error || (failed && !location)
        ? 'error'
        : !tasks.loaded
          ? 'loading'
          : 'ready'
  return { tasks, location, failed, work: { counts, status, live: !!runs } } as const
}

export type ClientWork = ReturnType<typeof useClientWork>['work']
