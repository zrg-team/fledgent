import { useMemo, useRef } from 'react'
import type { Ctx } from '../../app/context'
import { terminal } from '../../services/api'

/**
 * What the rows of the list can do. These functions stay the same as long as the page is open, so
 * that a row is only drawn again when its session has changed. `done` is called when one of them
 * has put something else on the page.
 */
export function useActs(ctx: Ctx, done?: () => void) {
  const now = useRef({ ctx, done })
  now.current = { ctx, done }
  return useMemo(() => {
    const on = () => now.current.ctx
    /** The same function, and then the list is done. */
    const last =
      <A extends unknown[]>(act: (...args: A) => void) =>
      (...args: A) => {
        act(...args)
        now.current.done?.()
      }
    type T = Ctx['terminals']
    type O = Ctx['outside']
    return {
      choose: last((...x: Parameters<T['choose']>) => on().terminals.choose(...x)),
      look: last((...x: Parameters<T['look']>) => on().terminals.look(...x)),
      bring: ((x) => on().outside.bring(x)) as (...x: Parameters<O['bring']>) => void,
      bringAll: ((all) => on().outside.bringAll(all)) as (...x: Parameters<O['bringAll']>) => void,
      stay: ((client, key) => on().outside.stay(client, key)) as (...x: Parameters<O['stay']>) => void,
      run: last((agent: string) => on().run(agent)),
      end: (id: string) => void terminal.stop(id).then(() => on().terminals.refresh()),
      forget: (id: string) => void terminal.close(id).then(() => on().terminals.refresh()),
      openProject: (agent: string) => on().openProject(agent),
      openTerminal: last((id: string) => on().openTerminal(id)),
    }
  }, [])
}
export type Acts = ReturnType<typeof useActs>
