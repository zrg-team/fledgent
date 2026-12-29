import type { Results, ResultSession } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { unseen } from '../../lib/sight'
import { demo, preview } from '../../services/api'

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
  const { t } = useI18n()
  const of = [id, session?.client, session?.key].join()
  const [state, set] = useState<{ of: string; results?: Results; problem?: Text }>({ of })
  const again = useRef<() => Promise<void>>(async () => {})
  const { results: found, problem } = state.of === of ? state : {}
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
          if (!stopped && mine === round) set({ of, results })
        } catch (e) {
          // The last list stays, with the reason why it stands still.
          if (!stopped && mine === round)
            set((old) => ({ ...(old.of === of ? old : { of }), problem: toText(e) }))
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
  const results = useMemo(() => (demo && found ? localizeSample(found, t) : found), [found, t])
  return { results, problem, refresh: useCallback(() => again.current(), []) }
}
