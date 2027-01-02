import { maxLive, type LiveDone, type LiveOf, type LiveWorks } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { startTransition, useEffect, useMemo, useState } from 'react'
import { useKept } from '../../lib/kept/kept'
import { share } from '../../lib/share'
import { unseen } from '../../lib/sight'
import { useSame, useShared } from '../../lib/useSteady'
import { running } from '../../services/api'
import { usualOf, type Usual } from './effort'
import type { Kept, Session, Sign } from './model'

/** The figures change slowly. A long log is read in parts, and the next one comes at once. */
const near = 4000
const soon = 250
/** The last answer failed. */
const later = 15000
/** From here on its client will soon sum up what was said. */
const full = 0.9

const nameOf = (s: { client: string; key: string | null }) => s.client + ':' + s.key

/** A conversation can change position or appear in two windows without needing another log read. */
export function workList(kept: Pick<Kept, 'client' | 'key' | 'ended'>[]) {
  const byName = new Map<string, LiveOf>()
  for (const s of kept)
    if (s.key && !s.ended) byName.set(nameOf(s), { client: s.client, key: s.key, runs: true })
  return [...byName.keys()].sort().map((key) => byName.get(key)!)
}

/** Split only when required. Within a batch the engine can compare all edits across sessions. */
export function workBatches(asked: LiveOf[]) {
  if (asked.length <= maxLive) return asked.length ? [asked] : []
  const batches: LiveOf[][] = []
  for (let i = 0; i < asked.length; i += maxLive) batches.push(asked.slice(i, i + maxLive))
  return batches
}

/** liveFile applies the first session's edits, using the other logs to separate changes. */
export function fileList(s: Session, sessions: Session[], path: string): LiveOf[] {
  if (!s.key) return []
  const first = { client: s.client, key: s.key, ...(!s.ended && { runs: true }) }
  const others = workList(sessions).filter((x) => nameOf(x) !== nameOf(s))
  if (others.length >= maxLive) {
    const shared = new Set(sessions.filter((x) => x.files.some((f) => f.path === path)).map(nameOf))
    others.sort((a, b) => Number(shared.has(nameOf(b))) - Number(shared.has(nameOf(a))))
  }
  return [first, ...others.slice(0, maxLive - 1)]
}

type State = {
  id: string
  /** Missing while reading, null once the engine says there is no log. */
  all: Map<string, LiveDone | null>
}

export function recordWork(old: State | undefined, id: string, asked: LiveOf[], reply: LiveWorks) {
  const same = old?.id === id ? old : undefined
  const all = new Map(same?.all)
  let changed = false
  asked.forEach((x, i) => {
    const name = nameOf(x)
    const done = reply.sessions[i]
    if (!done && reply.more) return
    const before = all.get(name)
    const next = done && nameOf(done) === name ? share(before, done) : null
    if (before !== next) {
      changed = true
      all.set(name, next)
    }
  })
  return !changed && same ? same : { id, all }
}

/** Adds to each session what its log says about the work in it. It rests while the window is hidden. */
export function useWork(id: string, kept: Kept[] | undefined) {
  const asked = useShared(useMemo(() => workList(kept ?? []), [kept]))
  // Keep results just until the ended cards fade away, including when no other sessions remain.
  const visible = useSame(
    (kept ?? [])
      .filter((s) => s.key)
      .map(nameOf)
      .sort(),
  )
  const { all } = useWorkRecords(id, asked, visible)
  const sessions = useMemo(() => {
    const active = new Set(asked.map((x) => x.key))
    return kept?.map((s): Session => {
      const done = s.key ? all?.get(nameOf(s)) : undefined
      const signs: Sign[] = done?.signs.filter((x) => x.kind !== 'clash' || active.has(x.other)) ?? []
      const share = s.window ? s.context / s.window : 0
      if (share >= full) signs.push({ kind: 'full', share })
      return {
        ...{ ...s, signs, files: done?.files ?? [] },
        work: done?.work ?? null,
        partialComparison: asked.length > maxLive,
        reading: !s.ended && !!s.key && done === undefined,
      }
    })
  }, [all, kept, asked])
  return useShared(sessions)
}

/** Read only the requested logs. Keep ended cards on the map until they fade away. */
export function useWorkRecords(id: string, asked: LiveOf[], visible: readonly string[]) {
  const [state, set] = useState<State>()
  const [problem, fail] = useState<Text>()
  useEffect(() => {
    set((old) => {
      if (old?.id !== id) return undefined
      const here = new Set(visible)
      const all = new Map([...old.all].filter(([name]) => here.has(name)))
      return all.size === old.all.size ? old : { id, all }
    })
  }, [id, visible])

  useEffect(() => {
    if (!asked.length) return
    const batches = workBatches(asked)
    let timer = 0,
      stopped = false,
      asking = false
    async function next() {
      clearTimeout(timer)
      if (asking) return
      asking = true
      let wait = near
      // Stay within the command limit without queuing many large log reads at once.
      for (const batch of batches) {
        if (unseen()) break
        let reply: LiveWorks
        try {
          reply = await running.work(id, batch)
          if (stopped) return
          fail(undefined)
          if (reply.more) wait = soon
        } catch (e) {
          if (stopped) return
          fail(toText(e))
          wait = later
          reply = { sessions: [], more: false }
        }
        startTransition(() => set((old) => recordWork(old, id, batch, reply)))
      }
      asking = false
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
  }, [id, asked])

  return { all: state?.id === id ? state.all : undefined, problem }
}

/** What is usual in a project. Undefined until it is known. */
export function useUsual(id: string): Usual | undefined {
  const { value, failed } = useLast(id)
  return useMemo(() => (value || failed ? usualOf(value?.sessions ?? []) : undefined), [value, failed])
}

/** The work in the last sessions. All of their logs are read for that, which can take seconds. */
export function useLast(id: string) {
  const { value, keep } = useKept('usual', id),
    [failed, fail] = useState('')
  useEffect(() => {
    let left = false
    running.usual(id).then(
      (last) => !left && keep(last),
      () => !left && fail(id),
    )
    return () => {
      left = true
    }
  }, [id])
  return { value, failed: failed === id }
}
