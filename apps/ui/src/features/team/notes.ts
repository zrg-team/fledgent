import type { TeamNotes } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { reread } from '../memory/store'
import { notesFor, teamOf, type NoteRequest } from './store'

export type Notes = ReturnType<typeof useNotes>

/** The notes of a member, and the way back from the last change to them. */
export function useNotes(project: string, member: string) {
  const [data, set] = useState<TeamNotes>(),
    [busy, wait] = useState(false),
    [problem, fail] = useState<Text>()
  // The change to the member itself that came right before it. After the next one, this is not the last.
  const [last, remember] = useState<{ token: string; revision: number }>()
  async function request(r: NoteRequest) {
    wait(true)
    fail(undefined)
    try {
      const next = await notesFor(project, member, r)
      set(next)
      if (r.op !== 'list') {
        // The graph is read from the memory of the whole project.
        reread()
        remember(
          next.token && r.op !== 'undo'
            ? { token: next.token, revision: teamOf(project).revision }
            : undefined,
        )
      }
      return true
    } catch (e) {
      fail(toText(e))
      // A session can have changed the same note. The next try starts from what is there now.
      if (r.op !== 'list') await notesFor(project, member, { op: 'list' }).then(set, () => undefined)
      return false
    } finally {
      wait(false)
    }
  }
  useEffect(() => void request({ op: 'list' }), [project, member])
  const busyNow = useRef(busy)
  busyNow.current = busy
  /** A session can write at any time. This reads what is new without being in the way. */
  const look = useCallback(() => {
    if (busyNow.current) return
    notesFor(project, member, { op: 'list' }).then(
      (next) => busyNow.current || set(next),
      () => undefined,
    )
  }, [project, member])
  return { data, busy, problem, last, request, look }
}
