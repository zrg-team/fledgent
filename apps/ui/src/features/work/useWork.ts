import type { WorkItem, WorkKind } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useState } from 'react'
import { keep, latest, useKept } from '../../lib/kept/kept'
import { unseen } from '../../lib/sight'
import { useLocal } from '../../lib/useLocal'
import { work } from '../../services/api'

/** While an agent works on it, and else. */
const often = 2500
const rare = 9000

/** The Overview and the work pages ask for the same list, so they wait for the same answer. */
const asking = new Map<string, Promise<void>>(),
  again = new Set<string>()
function read(project: string, kind: WorkKind): Promise<void> {
  const key = project + ' ' + kind
  const running = asking.get(key)
  if (running) {
    // What changed while that answer was on its way is asked for once more.
    again.add(key)
    return running
  }
  const ask = async () => {
    do {
      again.delete(key)
      keep('works', project, { kind, list: await work.look(project, kind) })
    } while (again.has(key))
  }
  const next = ask().finally(() => {
    asking.delete(key)
    again.delete(key)
  })
  asking.set(key, next)
  return next
}

/** The pictures, videos or texts of a project, as long as somebody looks at them. */
export function useWork(project: string, kind: WorkKind, working: boolean) {
  const { value } = useKept('works', project)
  const [failed, fail] = useState<{ project: string; problem: Text }>()
  const refresh = useCallback(
    () =>
      read(project, kind).then(
        () => fail(undefined),
        // The last list stays, with the reason why it stands still.
        (e) => fail({ project, problem: toText(e) }),
      ),
    [project, kind],
  )
  const wait = working ? often : rare
  useEffect(() => {
    let timer = 0,
      stopped = false
    async function next() {
      clearTimeout(timer)
      if (!unseen()) await refresh()
      if (!stopped) timer = window.setTimeout(next, wait)
    }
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
  }, [refresh, wait])
  return {
    // The project can have had another type at the last look.
    list: useLocal(value?.kind === kind ? value.list : undefined),
    problem: failed?.project === project ? failed.problem : undefined,
    refresh,
    /** One work has changed, and the answer has it already. */
    put: useCallback(
      (item: WorkItem) => {
        const now = latest('works', project)
        if (now?.kind !== kind) return
        const items = now.list.items.map((x) => (x.key === item.key ? item : x))
        keep('works', project, { kind, list: { ...now.list, items } })
      },
      [project, kind],
    ),
  }
}
