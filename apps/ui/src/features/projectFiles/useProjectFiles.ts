import type { FilesLook, View, WrittenFiles } from '@fledgent/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { filesBefore, written, type FilesAct } from '../../services/api'

/** What the page has shown last, so that it is there at once. */
const kept = new Map<string, WrittenFiles>()

/** The files of a project, and everything that can be done with them. */
export function useProjectFiles(a: View, done: () => void, fail: (e: unknown) => void) {
  const [found, set] = useState(() => kept.get(a.id)),
    [busy, work] = useState(false)
  const latest = useRef(0)
  const show = (next: WrittenFiles) => {
    kept.set(a.id, next)
    set(next)
  }
  const load = useCallback(() => {
    const now = ++latest.current
    written(a.id).then(
      (next) => now === latest.current && show(next),
      // An older service does not know the question. Then there is nothing to show.
      () => {},
    )
  }, [a.id])
  useEffect(() => {
    load()
    return () => void latest.current++
  }, [load, a.version, a.files?.mark, a.files?.place])
  /** Says whether it worked. */
  async function act(what: FilesAct) {
    work(true)
    latest.current++
    try {
      show(await written(a.id, what))
      // The numbers on the other pages follow.
      done()
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      work(false)
    }
  }
  return { found, busy, act, load }
}

/**
 * The source controls of a folder, and the files that are in it already. Nothing until the answer, and
 * without one only Fledgent can keep the files.
 */
export function useFilesLook(of?: { id: string } | { root: string }, again?: unknown) {
  const key = of && ('id' in of ? of.id : of.root)
  const [seen, set] = useState<{ key: string; look: FilesLook | 'failed' }>()
  useEffect(() => {
    if (!of || !key) return
    let stopped = false
    const look = () =>
      void filesBefore(of).then(
        (look) => !stopped && set({ key, look }),
        () => !stopped && set({ key, look: 'failed' }),
      )
    look()
    // Somebody can have installed a program or added a rule in the meantime.
    window.addEventListener('focus', look)
    return () => {
      stopped = true
      window.removeEventListener('focus', look)
    }
  }, [key, again])
  return seen?.key === key ? seen?.look : undefined
}
