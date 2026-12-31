import { useSyncExternalStore } from 'react'
import type { TeamApproval } from '@fledgent/contracts'
import { demo, teamRequest } from '../../services/api'

// One poll even when the selected terminal, Running and the header share the same request.
const listeners = new Set<() => void>()
const empty: TeamApproval[] = []
let rows = empty
let timer: ReturnType<typeof setTimeout> | undefined
let reading = false
function publish(next: TeamApproval[]) {
  if (rows.length === next.length && next.every((row, i) => rows[i].id === row.id)) return
  rows = next
  for (const notify of listeners) notify()
}
async function read() {
  if (reading || demo) return
  reading = true
  try {
    const result = await teamRequest<TeamApproval[]>({ op: 'teamPending' })
    if (listeners.size) publish(result)
  } catch {
    publish(empty)
  } finally {
    reading = false
    if (listeners.size) timer = setTimeout(read, 2000)
  }
}
function subscribe(update: () => void) {
  listeners.add(update)
  if (listeners.size === 1) void read()
  return () => {
    listeners.delete(update)
    if (!listeners.size) {
      clearTimeout(timer)
      rows = empty
    }
  }
}
const idle = () => () => {}
const get = () => rows
const none = () => empty
export function useApprovals(enabled = true) {
  return useSyncExternalStore(enabled ? subscribe : idle, enabled ? get : none, none)
}
export async function answer(request: string, allow: boolean) {
  await teamRequest<{ ok: true }>({ op: 'teamResolve', request, allow })
  publish(rows.filter((r) => r.id !== request))
}
