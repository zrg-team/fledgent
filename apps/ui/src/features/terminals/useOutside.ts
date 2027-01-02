import type { Client, ElsewhereSession, RunOptions } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { startTransition, useCallback, useState } from 'react'
import { opened } from '../../app/useOpening'
import { share } from '../../lib/share'
import { useEvery } from '../../lib/useEvery'
import { useLocal } from '../../lib/useLocal'
import { useSteady } from '../../lib/useSteady'
import { terminal } from '../../services/api'
import { keyOf, type Wanted } from './model'
import { roomFor } from './room'

/** How often they are asked for: where they are listed, and where only the main menu tells about them. */
const near = 2500
const far = 15000

type How = {
  options?: RunOptions
  /** The project that takes a session whose folder does not tell. */
  agent?: string
  /** Stops what it does, instead of waiting for it. */
  now?: boolean
  /** Leaves the page as it is. */
  quiet?: boolean
}

/** The sessions in other windows, and how they come into the app. */
export function useOutside(
  /** Absent while there is nobody that a session could belong to. */
  watch: 'near' | 'far' | undefined,
  {
    arrived,
    fail,
  }: {
    /** A session has come over. `show` opens it. */
    arrived: (id: string, show: boolean) => Promise<void>
    fail: (e: unknown) => void
  },
) {
  const [found, setList] = useState<ElsewhereSession[]>([]),
    [moving, setMoving] = useState<ReadonlySet<string>>(new Set()),
    [problems, setProblems] = useState<ReadonlyMap<string, Text>>(new Map()),
    [choosing, setChoosing] = useState<Wanted>(),
    [ready, setReady] = useState(false)
  const list = useLocal(found)
  const refresh = useCallback(async () => {
    await opened
    try {
      const next = await terminal.outside()
      startTransition(() => setList((old) => share(old, next)))
    } finally {
      startTransition(() => setReady(true))
    }
  }, [])
  useEvery(watch ? { near, far }[watch] : 0, 'outside', refresh)

  const note = (name: string, problem?: Text) =>
    setProblems((old) => {
      const next = new Map(old)
      if (problem) next.set(name, problem)
      else next.delete(name)
      return next
    })
  /** Goes on with a session in the app. One that works comes over when it is done. */
  async function bring(x: Wanted, { agent, now, quiet, options }: How = {}) {
    const name = keyOf(x),
      { client, key } = x
    if (moving.has(name)) return
    setMoving((old) => new Set(old).add(name))
    note(name)
    try {
      const busy = now ? 'stop' : 'wait'
      const id = await terminal.move({ client, key, agent, busy, options, size: roomFor() })
      setChoosing(undefined)
      if (id) await arrived(id, !quiet)
      await refresh().catch(() => {})
    } catch (e) {
      const problem = toText(e)
      if (typeof problem !== 'string' && problem.code === 'moveChoose' && !quiet) setChoosing(x)
      else {
        // Its row says why. Without a row the page has to.
        if (found.some((s) => keyOf(s) === name)) note(name, problem)
        else fail(e)
        setChoosing(undefined)
      }
    } finally {
      setMoving((old) => new Set([...old].filter((k) => k !== name)))
    }
  }
  return useSteady({
    /** The list is as new as it can be. */
    watching: watch === 'near',
    list,
    /** They were looked for, so an empty list means that there are none. */
    ready,
    moving,
    problems,
    bring,
    /** One after the other, because each one starts a client. */
    async bringAll(all: Wanted[]) {
      for (const x of all) await bring(x, { quiet: true })
    },
    async stay(client: Client, key: string) {
      await terminal.stay(client, key).catch(fail)
      await refresh().catch(() => {})
    },
    choosing,
    stopChoosing: () => setChoosing(undefined),
  })
}
export type Outside = ReturnType<typeof useOutside>
