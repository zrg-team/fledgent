import type { ResultSession } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useKept } from '../../lib/kept/kept'
import { unseen } from '../../lib/sight'
import { useLocal } from '../../lib/useLocal'
import { preview } from '../../services/api'

/** While the website starts, while an agent works, and else. */
const near = 1000
const often = 3000
const rare = 9000

/**
 * Follows what the agent makes, while the page is open and the window is visible. With `session` it
 * is only what this one makes. Without `follow` it looks again only when the work starts or ends.
 */
export function useResults(
  id: string | undefined,
  working: boolean,
  { session, follow = true }: { session?: ResultSession; follow?: boolean } = {},
) {
  const part = session ? session.client + ':' + session.key : '',
    of = id + part
  const { value: found, old, keep } = useKept('results', id, part),
    [failed, fail] = useState<{ of: string; problem: Text }>()
  const again = useRef<() => Promise<void>>(async () => {})
  const run = found?.run?.state
  const wait = run === 'starting' || run === 'installing' ? near : working ? often : rare
  useEffect(() => {
    if (!id) return
    const agent = id
    let timer = 0,
      stopped = false,
      round = 0
    async function next() {
      clearTimeout(timer)
      const mine = ++round
      if (!unseen())
        try {
          const results = await preview.list(agent, session)
          if (!stopped && mine === round) {
            keep(results)
            fail(undefined)
          }
        } catch (e) {
          // The last list stays, with the reason why it stands still.
          if (!stopped && mine === round) fail({ of, problem: toText(e) })
        }
      if (follow && !stopped && mine === round) timer = window.setTimeout(next, wait)
    }
    again.current = next
    const seen = () => {
      if (!unseen()) void next()
    }
    void next()
    document.addEventListener('visibilitychange', seen)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [of, wait, follow])
  const results = useLocal(found)
  const problem = failed?.of === of ? failed.problem : undefined
  return { results, old, problem, refresh: useCallback(() => again.current(), []) }
}
