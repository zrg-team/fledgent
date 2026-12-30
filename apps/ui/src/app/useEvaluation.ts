import type { Evaluations, View } from '@fledgent/contracts'
import { finished, isRunning } from '@fledgent/contracts'
import { startTransition, useEffect, useRef, useState } from 'react'
import { share } from '../lib/share'
import { unseen } from '../lib/sight'
import { evaluation } from '../services/api'

const every = 1000
const ended = (all: Evaluations = {}) =>
  Object.values(all)
    .map((run) => [run.since, run.ended, finished(run).length].join())
    .join('|')

/**
 * Follows the tests of new skills while they run. They go on in the background, so the regular
 * update would show each step late. A new result also changes the agent, which `refresh` gets.
 */
export function useEvaluation(a: View | undefined, refresh: () => void) {
  const [state, set] = useState<{ id: string; found: Evaluations }>()
  const latest = useRef({ a, refresh })
  latest.current = { a, refresh }
  const active =
    !!a &&
    (!!a.documents?.queue?.names.length ||
      (!!a.terminal && !a.terminal.ended) ||
      // What was asked for last knows best whether a long test still goes on.
      [a.evaluation, state?.id === a.id ? state.found : undefined].some((all) =>
        Object.values(all ?? {}).some((r) => isRunning(r)),
      ))
  const id = active ? a.id : undefined
  useEffect(() => {
    if (!id) return set(undefined)
    let timer = 0,
      stopped = false
    async function look() {
      if (!unseen())
        try {
          const found = await evaluation(id!)
          if (stopped) return
          startTransition(() => set((old) => share(old, { id: id!, found })))
          if (ended(found) !== ended(latest.current.a?.evaluation)) latest.current.refresh()
        } catch {
          // The last picture stays. The regular update tells what is wrong.
        }
      if (!stopped) timer = window.setTimeout(look, every)
    }
    void look()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [id])
  return state && state.id === id ? state.found : a?.evaluation
}
