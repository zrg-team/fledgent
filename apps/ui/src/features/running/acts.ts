import type { LiveAnswer } from '@fledgent/contracts'
import { createContext, use, useLayoutEffect, useMemo, useRef } from 'react'
import type { Ctx } from '../../app/context'
import { want } from '../../lib/wanted'
import { running, terminal } from '../../services/api'
import { showLive } from '../terminals/seen'
import { titleOf, type Kept, type Task } from './model'

/** What can be done with something that runs. Whoever does it hears of a problem from the page. */
export type Acts = {
  /** Resolves with whether it worked. */
  end: (what: () => Promise<unknown>) => Promise<boolean>
  endSession: (s: Kept) => Promise<void>
  endTask: (session: string, task: Task) => Promise<unknown>
  endProgram: (p: { pid: number; since: number }) => Promise<unknown>
  /** Starts or stops a container. */
  turn: (container: string, how: 'start' | 'stop') => Promise<void>
  /** Opens what answers at a port of this computer in the browser. */
  show: (port: number) => void
  /** Answers what a session in a terminal of the app asks. */
  answer: (s: Kept, ask: string, answers: LiveAnswer[]) => Promise<unknown>
  /** Goes to the session itself. */
  openSession: (s: Kept) => void
  fail: (error: unknown) => void
}
export const ActsContext = createContext<Acts | null>(null)
export const useActs = () => use(ActsContext)!

/**
 * In a terminal of the app and in one of its own a session can be closed. When another program has
 * started the client, only that one can close it.
 */
export const canClose = (s: Kept) => !s.ended && (!!s.terminal || (s.closes && !!s.key))

export function useMakeActs(ctx: Ctx, lookAgain: () => Promise<void>): Acts {
  const { a, terminals, fail } = ctx
  const { refresh } = terminals
  const now = useRef(ctx)
  useLayoutEffect(() => {
    now.current = ctx
  })
  return useMemo(
    () => ({
      async end(what) {
        try {
          await what()
          return true
        } catch (e) {
          fail(e)
          return false
        }
      },
      async endSession(s) {
        if (!s.terminal) {
          await running.endSession(a.id, s.client, s.key!)
          want('endedOutside', {
            agent: a.id,
            client: s.client,
            id: s.client + ':' + s.key,
            key: s.key!,
            title: titleOf(s) ?? s.key!,
            at: s.since || s.started,
          })
        } else {
          await terminal.stop(s.terminal)
          await refresh()
        }
      },
      endTask: (session, task) => running.endTask(a.id, session, task.id),
      endProgram: (p) => running.endProgram(a.id, p.pid, p.since),
      async turn(container, how) {
        await running.container(a.id, container, how)
        await lookAgain()
      },
      show: (port) => void running.show(a.id, port).catch(fail),
      answer: (s, ask, answers) => running.answer(a.id, s.terminal!, ask, answers),
      openSession: (s) => showLive(now.current, s),
      fail,
    }),
    [a.id, refresh, fail, lookAgain],
  )
}
