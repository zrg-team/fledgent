import type { AgentTerminal, ResultSession } from '@fledgent/contracts'
import { type CSSProperties, type ReactNode, useCallback, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Splitter } from '../../components/Splitter'
import { useSettled } from '../../lib/useSettled'
import { SessionResults } from '../preview/SessionResults'
import { useResults } from '../preview/useResults'
import { Files, findFile, type Hit } from './files'
import { focusTerminal } from './focus'

/** The session on the page, as far as its results need to know it. */
export type Maker = {
  /** The project it works in. Without one there is no folder to look into. */
  agent?: string | null
  session?: ResultSession
  working: boolean
  /** The terminal of the app that it runs in. Requests can go there. */
  terminal?: AgentTerminal
}
/** The button for the results in the header of a session. */
export type Made = { count: number; open: boolean; toggle: () => void }

/** Who only passes a session on the way to another one does not have its whole log read. */
const passing = 700

/** Lasts while the app is open, so that the page comes back the way it was left. */
let kept: { open: boolean; width?: number } = { open: false }

/** Whether the results stand beside the session. They stay there for the next one. */
export function useBeside() {
  const [state, set] = useState(kept)
  return {
    ...state,
    change: useCallback((next: Partial<typeof kept>) => set((kept = { ...kept, ...next })), []),
  }
}

/**
 * A session and, to its right, what it has made: a list, and each file with a click. The terminal
 * gets narrower for it, so nothing is covered.
 */
export function Beside({
  ctx,
  of,
  state,
  children,
}: {
  ctx: Ctx
  of: Maker
  state: ReturnType<typeof useBeside>
  children: (made?: Made) => ReactNode
}) {
  const { agent, session, working, terminal } = of
  const { width, change } = state
  const a = ctx.db.agents.find((x) => x.id === agent)
  const open = state.open && !!a,
    name = [agent, session?.client, session?.key].join()
  const stays = useSettled(name, passing)
  const now = useResults(session && (open || stays) ? a?.id : undefined, working, {
    session,
    follow: open,
  })
  const [picked, pick] = useState<Hit & { of: string }>()
  const files = now.results?.files
  const links = useMemo(
    () => ({
      find: (text: string) => files && findFile(files, text),
      open(hit: Hit) {
        pick({ ...hit, of: name })
        change({ open: true })
      },
    }),
    [files, name, change],
  )
  function close() {
    change({ open: false })
    pick(undefined)
    focusTerminal()
  }
  const made: Made | undefined = a && {
    count: (files?.length ?? 0) + (now.results?.more ?? 0),
    open,
    toggle: open ? close : () => change({ open: true }),
  }
  return (
    <Files value={links}>
      <div className="tmBeside" data-open={open}>
        {children(made)}
        {open && (
          <div
            className="tmMade"
            style={width ? ({ '--made': width + 'px' } as CSSProperties) : undefined}
          >
            <Splitter resize={(width) => change({ width })} />
            <SessionResults
              key={name}
              ctx={{ ...ctx, a }}
              terminal={terminal}
              known={!!session}
              now={now}
              picked={picked?.of === name ? picked : undefined}
              pick={(hit) => pick(hit && { ...hit, of: name })}
              close={close}
            />
          </div>
        )}
      </div>
    </Files>
  )
}
