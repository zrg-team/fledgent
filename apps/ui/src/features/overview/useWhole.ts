import type { Live } from '@fledgent/contracts'
import { useEffect, useMemo, useRef } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { useLocal } from '../../lib/useLocal'
import { useUsage } from '../costs/useUsage'
import { waysOf } from '../grown/ways'
import { reread, usePlace } from '../memory/store'
import { useTidy } from '../memory/tidy/useTidy'
import { useResults } from '../preview/useResults'
import { useStorage } from '../storage/useStorage'
import { growingOf } from '../grown/growing'
import { lessonsOf, runsOf, waitingOf } from './model'

/**
 * Memories are written by sessions, and those that end are noticed. So this is only for what somebody
 * changes in a file. Each question wakes up a program that rests otherwise.
 */
const rare = 300000

/** The last value for as long as the new one says the same, so that nothing is drawn again for it. */
function useSame<T>(next: T): T {
  const last = useRef(next)
  if (JSON.stringify(last.current) !== JSON.stringify(next)) last.current = next
  return last.current
}

/** Everything that the overview says about the project, each part from where its own page has it. */
export function useWhole(ctx: Ctx, now: Live | undefined, tidies: boolean) {
  const { t } = useI18n()
  const { a } = ctx
  const live = useLocal(now)
  // What a session does at each moment is on its own page. Here only its name and its state count.
  const here = ctx.terminals.list.filter((x) => x.agent === a.id && !x.ended)
  const runs = useSame(live && runsOf(live, here)),
    branches = useSame(
      useMemo(() => live && [{ id: '', branch: live.branch }, ...live.trees].map(plainTree), [live]),
    )
  const { value: memory, problem: unread } = usePlace(a.id, rare),
    { value: tidy } = useTidy(a.id, false, rare)
  const busy = runs?.filter((r) => r.state === 'working').length ?? 0,
    before = useRef(busy)
  useEffect(() => {
    if (busy < before.current) reread()
    before.current = busy
  }, [busy])
  // The project is a new object after each update. The map is only measured again for a new list.
  const ways = useSame(useMemo(() => waysOf(a, t), [a, t])),
    skills = useSame(useMemo(() => growingOf(a, ways, t), [a, ways, t]))
  const { results } = useResults(a.id, busy > 0, { follow: false })
  const usage = useUsage(ctx).data,
    storage = useStorage(ctx, false).totals
  const lessons = useMemo(() => lessonsOf(skills, memory, t), [skills, memory, t])
  return {
    ...{ runs, branches, memory, unread, tidy, ways, skills, results, usage, storage, lessons },
    waiting: waitingOf(skills, runs ?? [], tidies ? undefined : memory),
  }
}
export type Whole = ReturnType<typeof useWhole>
const plainTree = ({ id, branch }: { id: string; branch: string | null }) => ({ id, branch })
